import type { MedusaContainer, UpdateStoreDTO } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import {
  batchLinksWorkflow,
  createLocationFulfillmentSetWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createServiceZonesWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows";
import { STRIPE_PAYMENT_PROVIDER_ID } from "~/payment/stripe";
import { createTaxRegionWithAudit } from "~/workflows/tax-rate-audit-operations";
import type { TaxRateAuditActor } from "~/modules/tax-rate-audit";
import { onlyCreated } from "./created";
import type { ServiceZone, TerritoryDeclaration } from "./declaration";
import {
  findDeclaredStockLocation,
  findRegionForDeclaration,
  findSalesChannelByName,
  findShippingProfile,
  findStockLocationById,
  findStore,
  findTaxRegionsForDeclaration,
  SHIPPING_PROFILE_TYPE,
} from "./queries";

type AnyTerritoryDeclaration = TerritoryDeclaration<string, `${string}-${string}`>;
type AnyServiceZone = ServiceZone<`${string}-${string}`>;

/** The Service Zones of one fulfillment set, and what their options have in common. */
type DeclaredZones = {
  readonly set: { readonly name: string; readonly type: "shipping" | "pickup" };
  readonly zones: ReadonlyArray<AnyServiceZone>;
  readonly shipping_profile_id: string;
  readonly type: { readonly label: string; readonly description: string; readonly code: string };
};

const zonesOf = (
  { serviceZones, pickupZone }: AnyTerritoryDeclaration,
  shippingProfileId: string,
): ReadonlyArray<DeclaredZones> => [
  {
    set: { name: "Shipping", type: "shipping" },
    zones: serviceZones,
    shipping_profile_id: shippingProfileId,
    type: { label: "Delivery", description: "A carrier brings it.", code: "delivery" },
  },
  ...(pickupZone
    ? [
        {
          set: { name: "Pickup", type: "pickup" },
          zones: [pickupZone],
          shipping_profile_id: shippingProfileId,
          type: { label: "Pickup", description: "The Shopper collects it.", code: "pickup" },
        } as const,
      ]
    : []),
];

/** The identifiers that a caller needs to use what the seed created. */
export type SeededTerritory = {
  regionId: string;
  salesChannelId: string;
  shippingProfileId: string;
  currency: string;
};

/**
 * The tax provider that Medusa includes. It reads the rates in this project
 * and does not call an external tax service. A Tax Region carries a parent or
 * a provider, never both. Only the country-level Tax Region gets this one.
 */
const SYSTEM_TAX_PROVIDER = "tp_system";

const SALES_CHANNEL_NAME = "Default Sales Channel";
const SHIPPING_PROFILE_NAME = "Default";
/** An Operator gives the parcel to the carrier, or to the Shopper in the shop. */
const MANUAL_FULFILLMENT_PROVIDER = "manual_manual";
const SEEDED_BY = "seed";
const SEED_ACTOR: TaxRateAuditActor = { kind: "system", id: SEEDED_BY };

/**
 * Applies a Territory Declaration to the database. It creates nothing that a
 * Shopper sees, so it is safe against a live store. `./probe.ts` is not.
 *
 * The seed is idempotent by identity and not by a marker. It finds each piece
 * by something stable: the Region by the country it carries, a Tax Region by
 * its Province, a Service Zone by its name. It creates a piece only when that
 * piece is absent. A second run therefore creates nothing, and a run against a
 * database that has some of the model creates the rest.
 *
 * The seed creates, but it does not correct. It keeps a Region or a rate that
 * an Operator changed in the admin. This is deliberate: the database is
 * authoritative, and the Declaration only starts a new one. A seed that
 * converges reverts a lawful rate change at the next deploy.
 *
 * This holds for a Service Zone too. The seed creates a zone that is absent,
 * and it never edits one that is there. `ensureServiceZones` says why. A zone
 * without a shipping option gets the declared one.
 */
export async function seedTerritory<
  const Country extends string,
  const ProvinceCode extends `${NoInfer<Country>}-${string}`,
>(
  container: MedusaContainer,
  declaration: TerritoryDeclaration<Country, ProvinceCode>,
): Promise<SeededTerritory> {
  const salesChannelId = await ensureSalesChannel(container);
  const shippingProfileId = await ensureShippingProfile(container);
  const regionId = await ensureRegion(container, declaration);
  await ensureTaxRegions(container, declaration);

  const stockLocationId = await ensureStockLocation(container, salesChannelId, declaration);
  for (const zones of zonesOf(declaration, shippingProfileId)) {
    await ensureServiceZones(container, stockLocationId, zones, declaration);
  }

  await ensureStoreDefaults(container, { salesChannelId, regionId }, declaration);

  return { regionId, salesChannelId, shippingProfileId, currency: declaration.currency };
}

async function ensureSalesChannel(container: MedusaContainer): Promise<string> {
  // Medusa creates a Store and a default Sales Channel on first boot. The seed
  // uses that channel, because the Store ignores any second channel.
  const store = await findStore(container);
  const existing = store?.default_sales_channel_id;
  if (existing) {
    return existing;
  }

  const channel = await findSalesChannelByName(container, SALES_CHANNEL_NAME);

  if (channel) {
    return channel.id;
  }

  const { result } = await createSalesChannelsWorkflow(container).run({
    input: { salesChannelsData: [{ name: SALES_CHANNEL_NAME }] },
  });

  return onlyCreated(result, "Sales Channel").id;
}

/** Medusa ships no Product without a profile, and the catalog import uses this one. */
async function ensureShippingProfile(container: MedusaContainer): Promise<string> {
  const profile = await findShippingProfile(container);

  if (profile) {
    return profile.id;
  }

  const { result } = await createShippingProfilesWorkflow(container).run({
    input: { data: [{ name: SHIPPING_PROFILE_NAME, type: SHIPPING_PROFILE_TYPE }] },
  });

  return onlyCreated(result, "Shipping Profile").id;
}

async function ensureRegion(
  container: MedusaContainer,
  declaration: AnyTerritoryDeclaration,
): Promise<string> {
  // The lookup uses the country and not the name. A country belongs to exactly
  // one Region.
  const existing = await findRegionForDeclaration(container, declaration);

  if (existing) {
    return existing.id;
  }

  const { result } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: declaration.regionName,
          currency_code: declaration.currency,
          countries: [declaration.country],
          payment_providers: [STRIPE_PAYMENT_PROVIDER_ID],
          // Set here and not left to the default. If this flag is off, the
          // Store API returns a price with no tax. Tax is the one thing that
          // this Province model exists to compute.
          automatic_taxes: true,
        },
      ],
    },
  });

  return onlyCreated(result, "Region").id;
}

async function ensureTaxRegions(
  container: MedusaContainer,
  declaration: AnyTerritoryDeclaration,
): Promise<void> {
  const taxRegions = await findTaxRegionsForDeclaration(container, declaration);

  // The country-level Tax Region is not one entry among many. If no parent
  // region exists, Medusa returns no tax line for an address in the declared
  // country. This region also carries the default regime, which every Province
  // without its own regime uses.
  let parentId = taxRegions.find((region) => region.province_code === null)?.id;

  if (!parentId) {
    const region = await createTaxRegionWithAudit(container, {
      data: {
        country_code: declaration.country,
        provider_id: SYSTEM_TAX_PROVIDER,
        default_tax_rate: { ...declaration.defaultRegime },
        created_by: SEEDED_BY,
      },
      actor: SEED_ACTOR,
      operationId: `seed:tax-region:${declaration.country}:country`,
    });

    parentId = region.id;
  }

  const missing = declaration.provinceRegimes.flatMap((regime) =>
    regime.provinces
      .filter((province) => !taxRegions.some((region) => region.province_code === province))
      .map((province) => ({
        country_code: declaration.country,
        province_code: province,
        parent_id: parentId,
        default_tax_rate: {
          name: regime.name,
          code: regime.code,
          rate: regime.rate,
        },
        created_by: SEEDED_BY,
      })),
  );

  if (!missing.length) {
    return;
  }

  for (const region of missing) {
    await createTaxRegionWithAudit(container, {
      data: region,
      actor: SEED_ACTOR,
      operationId: `seed:tax-region:${declaration.country}:${region.province_code}`,
    });
  }
}

/**
 * Fails loudly when a stock location read returns nothing.
 *
 * The seed creates the location before it reads it back, so an absent location
 * means the create failed without an error. That is worth a stack trace here
 * and not a `TypeError` three lines later.
 */
const requireStockLocation = (
  location: Awaited<ReturnType<typeof findDeclaredStockLocation>>,
  declaration: AnyTerritoryDeclaration,
) => {
  if (!location) {
    throw new Error(
      `The seed created the stock location ${declaration.stockLocationName}, but it cannot find it again.`,
    );
  }

  return location;
};

const provinceGeoZone = <Country extends string>(
  country: Country,
  province: `${NoInfer<Country>}-${string}`,
) => ({
  type: "province" as const,
  country_code: country,
  province_code: province,
});

async function ensureStockLocation(
  container: MedusaContainer,
  salesChannelId: string,
  declaration: AnyTerritoryDeclaration,
): Promise<string> {
  let location = await findDeclaredStockLocation(container, declaration);

  if (!location) {
    // The location has no address. An Operator enters the address of the shop.
    // Shipping resolves from the Service Zones and not from this location.
    await createStockLocationsWorkflow(container).run({
      input: { locations: [{ name: declaration.stockLocationName }] },
    });

    location = requireStockLocation(
      await findDeclaredStockLocation(container, declaration),
      declaration,
    );
  }

  if (!location.sales_channels?.some((channel) => channel?.id === salesChannelId)) {
    await linkSalesChannelsToStockLocationWorkflow(container).run({
      input: { id: location.id, add: [salesChannelId] },
    });
  }

  if (
    !location.fulfillment_providers?.some(
      (provider) => provider?.id === MANUAL_FULFILLMENT_PROVIDER,
    )
  ) {
    await batchLinksWorkflow(container).run({
      input: {
        create: [
          {
            [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
            [Modules.FULFILLMENT]: { fulfillment_provider_id: MANUAL_FULFILLMENT_PROVIDER },
          },
        ],
      },
    });
  }

  return location.id;
}

/**
 * Makes sure that a fulfillment set has the declared Service Zones, and that
 * each zone has a way to receive an Order.
 *
 * A Service Zone belongs to a fulfillment set, and a fulfillment set belongs to
 * a stock location. The type of the set says if an Order goes to the Shopper or
 * waits in the shop.
 */
async function ensureServiceZones(
  container: MedusaContainer,
  stockLocationId: string,
  { set, zones, ...options }: DeclaredZones,
  declaration: AnyTerritoryDeclaration,
): Promise<void> {
  const readSet = async () =>
    requireStockLocation(
      await findStockLocationById(container, stockLocationId),
      declaration,
    ).fulfillment_sets?.find((candidate) => candidate?.name === set.name);

  if (!(await readSet())) {
    await createLocationFulfillmentSetWorkflow(container).run({
      input: { location_id: stockLocationId, fulfillment_set_data: set },
    });
  }

  const before = await readSet();
  if (!before) {
    throw new Error(
      `The seed created the fulfillment set ${set.name}, but it cannot find it again.`,
    );
  }

  const newZones = zones.filter(
    ({ name }) => !before.service_zones?.some((existing) => existing?.name === name),
  );

  // A zone the seed creates gets its Provinces. A zone that exists gets
  // nothing, not even a Province this list has and the zone does not.
  //
  // The seed cannot tell a gap from a removal: an Operator who stops shipping
  // to a Province leaves a hole that looks exactly like one the seed never
  // filled. It runs on every deploy, so a seed that filled holes would undo
  // that Operator on the next one, every time, with no way to make the change
  // stick. Provinces a zone needs and does not have are added in the admin.
  if (newZones.length > 0) {
    await createServiceZonesWorkflow(container).run({
      input: {
        data: newZones.map((zone) => ({
          name: zone.name,
          fulfillment_set_id: before.id,
          geo_zones: zone.provinces.map((province) =>
            provinceGeoZone(declaration.country, province),
          ),
        })),
      },
    });
  }

  // An Operator can rename an option, so its name identifies nothing. A zone
  // with any option belongs to the Operator, prices included.
  const empty = ((await readSet())?.service_zones ?? []).flatMap((existing) => {
    const zone = zones.find(({ name }) => name === existing?.name);

    return existing && zone && !existing.shipping_options?.length ? { id: existing.id, zone } : [];
  });
  if (empty.length > 0) {
    await createShippingOptionsWorkflow(container).run({
      input: empty.map(({ id, zone }) => ({
        ...options,
        name: zone.shipping.name,
        service_zone_id: id,
        provider_id: MANUAL_FULFILLMENT_PROVIDER,
        price_type: "flat",
        prices: pricesOf(zone, declaration),
        rules: [
          { attribute: "enabled_in_store", operator: "eq", value: "true" },
          { attribute: "is_return", operator: "eq", value: "false" },
        ],
      })),
    });
  }
}

/** Medusa stores a price without tax. Six decimals bring the declared price back exactly. */
function pricesOf(zone: AnyServiceZone, declaration: AnyTerritoryDeclaration) {
  const rates = new Set(
    zone.provinces.map(
      (province) =>
        (
          declaration.provinceRegimes.find(({ provinces }) => provinces.includes(province)) ??
          declaration.defaultRegime
        ).rate,
    ),
  );
  const [rate, ...others] = rates;
  if (rate === undefined || others.length > 0) {
    throw new Error(`The Service Zone ${zone.name} needs one tax rate to have one shipping price.`);
  }

  const { price, freeFrom } = zone.shipping;
  const currency_code = declaration.currency;

  return [
    { currency_code, amount: Number((price / (1 + rate / 100)).toFixed(6)) },
    ...(freeFrom === undefined
      ? []
      : [
          {
            currency_code,
            amount: 0,
            rules: [{ attribute: "item_total", operator: "gte" as const, value: freeFrom }],
          },
        ]),
  ];
}

async function ensureStoreDefaults(
  container: MedusaContainer,
  defaults: { salesChannelId: string; regionId: string },
  declaration: AnyTerritoryDeclaration,
): Promise<void> {
  const store = await findStore(container);

  // Medusa creates the Store when the application boots, and `db:migrate` runs
  // before any boot. So on a database that has never served a request there is
  // no Store to update, and the seed makes it.
  //
  // Medusa's own default step takes the first Store it finds and creates one
  // only when there is none, so the boot that follows adopts this one rather
  // than adding a second.
  if (!store) {
    await createStoresWorkflow(container).run({
      input: {
        stores: [
          {
            supported_currencies: [{ currency_code: declaration.currency, is_default: true }],
            default_sales_channel_id: defaults.salesChannelId,
            default_region_id: defaults.regionId,
          },
        ],
      },
    });

    return;
  }

  const currencies = (store.supported_currencies ?? []).flatMap((currency) =>
    currency?.currency_code ? [currency.currency_code] : [],
  );
  const update: UpdateStoreDTO = {};

  // An Operator can price a Variant in the declared currency only when the
  // Store supports it. The seed appends and does not assign. A currency that
  // somebody added in the admin stays.
  if (!currencies.includes(declaration.currency)) {
    update.supported_currencies = [
      ...currencies.map((currency_code) => ({ currency_code })),
      { currency_code: declaration.currency, is_default: !currencies.length },
    ];
  }

  if (!store.default_sales_channel_id) {
    update.default_sales_channel_id = defaults.salesChannelId;
  }

  // The default Region lets the Store API resolve a price when a request has
  // no region_id. The storefront sends such a request before a Shopper selects
  // anything.
  if (!store.default_region_id) {
    update.default_region_id = defaults.regionId;
  }

  if (!Object.keys(update).length) {
    return;
  }

  await updateStoresWorkflow(container).run({
    input: { selector: { id: store.id }, update },
  });
}

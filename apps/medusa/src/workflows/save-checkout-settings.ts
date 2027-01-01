import { isDeepStrictEqual } from "node:util";
import type { UpsertServiceZoneDTO } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  createShippingOptionsWorkflow,
  deleteServiceZonesWorkflow,
  releaseLockStep,
  setShippingOptionsPricesStep,
  updateShippingOptionsWorkflow,
} from "@medusajs/medusa/core-flows";
import { country } from "@mze-store/territory/spain";
import type { SaveCheckout } from "~/api/admin/checkout/schema";
import {
  DELIVERY_TYPE,
  MANUAL_FULFILLMENT_PROVIDER,
  storedPrices,
  storeRules,
} from "~/checkout/delivery-option";
import { readPause } from "~/checkout/pause";
import { readCheckout } from "~/checkout/read-settings";
import type { StoredCheckout } from "~/checkout/read-settings";
import { problemsOf, zoneTax } from "~/checkout/settings";
import type { Pause, Pickup, Zone } from "~/checkout/settings";
import { findShippingProfile } from "~/territory/queries";

const LOCK = "checkout-settings";

type StoredZone = StoredCheckout["zones"][number];

/** A Province that stays keeps its row, and each new one gets a row. */
const areasOf = ({ provinces }: Zone, stored: StoredZone | undefined) =>
  provinces.map((code) => {
    const kept = stored?.geo_zones.find(
      ({ type, province_code: province }) => type === "province" && province === code,
    );

    return kept
      ? { id: kept.id }
      : { type: "province" as const, country_code: country, province_code: code };
  });

const addressOf = ({ address }: Pickup) =>
  address && {
    address_1: address.street,
    postal_code: address.postal_code,
    city: address.city,
    country_code: country,
  };

/** Compares what the Operator wants with the database, and refuses what no Shopper could use. */
const planStep = createStep(
  "plan-checkout-settings",
  async ({ revision, settings }: SaveCheckout, { container }) => {
    const { response, stored } = await readCheckout(container);
    if (response.revision !== revision) {
      throw new MedusaError(
        // Medusa replaces the message of a CONFLICT with its own.
        MedusaError.Types.NOT_ALLOWED,
        "Somebody else changed these settings in the meantime. Load the page again to see them.",
      );
    }
    const before = response.settings;
    const unknown = settings.zones.filter(
      ({ id, rates }) =>
        (id !== undefined && !before.zones.some((zone) => zone.id === id)) ||
        rates.some(
          (rate) =>
            rate.id !== undefined &&
            !before.zones
              .find((zone) => zone.id === id)
              ?.rates.some((known) => known.id === rate.id),
        ),
    );
    const problems = [
      ...problemsOf(settings, response.taxes),
      ...unknown.map(({ name }) => `${name} names a zone or a price that does not exist.`),
      ...(Boolean(settings.pickup) === Boolean(before.pickup)
        ? []
        : ["The shop cannot get or lose its pickup here."]),
    ];
    if (problems.length > 0) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, problems.join(" "));
    }

    const zones = settings.zones.map((zone) => {
      const known = before.zones.find(({ id }) => id === zone.id);
      const percent = zoneTax(zone, response.taxes)?.percent ?? 0;
      const isSameTax = known && zoneTax(known, response.taxes)?.percent === percent;

      return {
        zone,
        isChanged:
          known?.name !== zone.name ||
          !isDeepStrictEqual(known.provinces.toSorted(), zone.provinces.toSorted()),
        rates: zone.rates
          .filter(
            (rate) =>
              !isSameTax || !known.rates.some((earlier) => isDeepStrictEqual(earlier, rate)),
          )
          .map((rate) => ({
            id: rate.id,
            zone: zone.name,
            option: {
              name: rate.name,
              metadata: { is_example: rate.is_example },
              prices: storedPrices(rate, percent, response.currency_code),
            },
          })),
      };
    });
    const rates = zones.flatMap((zone) => zone.rates);
    const profile = await findShippingProfile(container);
    const pickup =
      settings.pickup && stored.pickup && !isDeepStrictEqual(settings.pickup, before.pickup)
        ? { ...stored.pickup, settings: settings.pickup }
        : undefined;

    return new StepResponse({
      removed: before.zones
        .filter(({ id }) => !settings.zones.some((zone) => zone.id === id))
        .map(({ id = "" }) => id),
      zones: zones
        .filter(({ isChanged }) => isChanged)
        .map(({ zone }) => ({
          ...(zone.id ? { id: zone.id } : { fulfillment_set_id: stored.shippingSetId }),
          name: zone.name,
          geo_zones: areasOf(
            zone,
            stored.zones.find(({ id }) => id === zone.id),
          ),
        })),
      created: rates
        .filter(({ id }) => id === undefined)
        .map(({ zone, option }) => ({
          zone,
          zoneId: settings.zones.find(({ name }) => name === zone)?.id,
          option: {
            ...option,
            shipping_profile_id: profile?.id ?? "",
            provider_id: MANUAL_FULFILLMENT_PROVIDER,
            price_type: "flat" as const,
            type: DELIVERY_TYPE,
            rules: storeRules(true),
          },
        })),
      updated: [
        ...rates.flatMap(({ id, option: { name, metadata } }) =>
          id ? [{ id, name, metadata }] : [],
        ),
        ...(pickup
          ? [
              {
                id: pickup.optionId,
                name: pickup.settings.name,
                rules: storeRules(pickup.settings.is_offered),
              },
            ]
          : []),
      ],
      prices: rates.flatMap(({ id, option: { prices } }) => (id ? [{ id, prices }] : [])),
      shop: pickup
        ? {
            locationId: pickup.locationId,
            address: addressOf(pickup.settings),
            openingHours: pickup.settings.opening_hours,
          }
        : undefined,
      pause: isDeepStrictEqual(settings.pause, before.pause) ? undefined : { is: settings.pause },
    });
  },
);

/** Writes the zones, and answers with the id of each by its name. */
const saveZonesStep = createStep(
  "save-service-zones",
  async (zones: Array<UpsertServiceZoneDTO>, { container }) => {
    const service = container.resolve(Modules.FULFILLMENT);
    const ids = zones.flatMap(({ id }) => id ?? []);
    const before = ids.length
      ? await service.listServiceZones({ id: ids }, { relations: ["geo_zones"] })
      : [];
    const saved = zones.length ? await service.upsertServiceZones(zones) : [];

    return new StepResponse(
      saved.map(({ id, name }) => ({ id, name })),
      { before, created: saved.flatMap(({ id }) => (ids.includes(id) ? [] : [id])) },
    );
  },
  async (done, { container }) => {
    if (!done) {
      return;
    }
    const service = container.resolve(Modules.FULFILLMENT);
    await service.deleteServiceZones(done.created);
    await service.upsertServiceZones(
      done.before.map(({ id, name, geo_zones: areas }) => ({
        id,
        name,
        geo_zones: areas.map(({ type, country_code, province_code }) =>
          type === "province"
            ? { type, country_code, province_code: province_code ?? "" }
            : { type: "country" as const, country_code },
        ),
      })),
    );
  },
);

interface Shop {
  readonly locationId: string;
  readonly address: ReturnType<typeof addressOf>;
  readonly openingHours: string;
}

/**
 * Writes where the shop is and when it is open.
 *
 * It calls the module and not `updateStockLocationsWorkflow`, which loses the
 * address of a location that had none before.
 */
const saveShopStep = createStep(
  "save-shop",
  async (shop: Shop | undefined, { container }) => {
    if (!shop) {
      return new StepResponse(undefined);
    }
    const { locationId, address, openingHours } = shop;
    const service = container.resolve(Modules.STOCK_LOCATION);
    const { address: before, metadata } = await service.retrieveStockLocation(locationId, {
      relations: ["address"],
    });
    await service.updateStockLocations(locationId, {
      ...(address ? { address } : { address_id: null }),
      metadata: { ...metadata, opening_hours: openingHours },
    });

    return new StepResponse(undefined, { locationId, before, metadata });
  },
  async (done, { container }) => {
    if (!done) {
      return;
    }
    const { locationId, before, metadata } = done;
    await container.resolve(Modules.STOCK_LOCATION).updateStockLocations(locationId, {
      ...(before
        ? {
            address: {
              address_1: before.address_1,
              postal_code: before.postal_code ?? "",
              city: before.city ?? "",
              country_code: before.country_code,
            },
          }
        : { address_id: null }),
      metadata: metadata ?? {},
    });
  },
);

const savePauseStep = createStep(
  "save-pause",
  async (change: { readonly is: Pause | null } | undefined, { container }) => {
    if (!change) {
      return new StepResponse(undefined);
    }
    const { storeId, metadata = null } = await readPause(container);
    // Medusa replaces all of the metadata, so the rest of it comes along.
    await container
      .resolve(Modules.STORE)
      .updateStores(storeId, { metadata: { ...metadata, pause: change.is } });

    return new StepResponse(undefined, { storeId, metadata });
  },
  async (done, { container }) => {
    if (done) {
      await container
        .resolve(Modules.STORE)
        .updateStores(done.storeId, { metadata: done.metadata });
    }
  },
);

/**
 * Applies the settings of the checkout page, all of them or none.
 *
 * It writes only what changed, so a price that nobody touched keeps the exact
 * amount in the database.
 */
export const saveCheckoutSettingsWorkflow = createWorkflow(
  "save-checkout-settings",
  (input: WorkflowData<SaveCheckout>) => {
    acquireLockStep({ key: LOCK, timeout: 5, ttl: 30 });
    const plan = planStep(input);

    // First, because a new zone can take the name of one that goes away.
    when("zones-go", plan, ({ removed }) => removed.length > 0).then(() => {
      deleteServiceZonesWorkflow.runAsStep({ input: { ids: plan.removed } });
    });
    const saved = saveZonesStep(plan.zones);
    when("prices-come", plan, ({ created }) => created.length > 0).then(() => {
      createShippingOptionsWorkflow.runAsStep({
        input: transform({ plan, saved }, ({ plan: { created }, saved: zones }) =>
          created.map(({ zone, zoneId, option }) => ({
            ...option,
            service_zone_id: zoneId ?? zones.find(({ name }) => name === zone)?.id ?? "",
          })),
        ),
      });
    });
    when("prices-change", plan, ({ updated }) => updated.length > 0).then(() => {
      updateShippingOptionsWorkflow.runAsStep({ input: plan.updated });
      // The workflow above matches prices to options by their position, and the
      // database gives the options back in another order. This step has the IDs.
      setShippingOptionsPricesStep(plan.prices);
    });
    saveShopStep(plan.shop);
    savePauseStep(plan.pause);
    releaseLockStep({ key: LOCK });
  },
);

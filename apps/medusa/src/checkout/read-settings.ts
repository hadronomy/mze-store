import { createHash } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { country, provinces } from "@mze-store/territory/spain";
import type { ProvinceCode } from "@mze-store/territory/spain";
import { CURRENCY } from "~/territory/spain";
import { readPause } from "./pause";
import { withTax, zoneTax } from "./settings";
import type { CheckoutSettingsResponse, ProvinceTax, Rate } from "./settings";
import { readUntaxed } from "./untaxed";

const Text = z.string().nullish();

const StoredPrice = z.object({
  amount: z.coerce.number(),
  price_rules: z.array(
    z.object({ attribute: z.string(), operator: z.string(), value: z.string() }),
  ),
});

const StoredOption = z.object({
  id: z.string(),
  name: z.string(),
  price_type: z.string(),
  metadata: z.object({ is_example: z.boolean().optional() }).nullish(),
  rules: z.array(z.object({ attribute: z.string(), value: z.unknown() })),
  prices: z.array(StoredPrice),
});

const StoredSet = z.object({
  id: z.string(),
  type: z.string(),
  location: z.object({
    id: z.string(),
    address: z.object({ address_1: Text, postal_code: Text, city: Text }).nullish(),
    metadata: z.object({ opening_hours: z.string().optional() }).nullish(),
  }),
  service_zones: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      geo_zones: z.array(
        z.object({
          id: z.string(),
          type: z.string(),
          country_code: z.string(),
          province_code: Text,
        }),
      ),
      shipping_options: z.array(StoredOption),
    }),
  ),
});

const StoredTaxRegion = z.object({
  province_code: Text,
  tax_rates: z.array(
    z.object({ name: z.string(), rate: z.coerce.number(), is_default: z.boolean() }),
  ),
});

type StoredZone = z.infer<typeof StoredSet>["service_zones"][number];

/** The rows behind the settings, for the workflow that changes them. */
export interface StoredCheckout {
  readonly shippingSetId: string;
  readonly zones: ReadonlyArray<StoredZone>;
  readonly pickup: { readonly optionId: string; readonly locationId: string } | undefined;
}

export interface Checkout {
  readonly response: CheckoutSettingsResponse;
  readonly stored: StoredCheckout;
}

/** An area without a Province is the whole country, so it covers each of them. */
const provincesOf = ({ geo_zones: areas }: StoredZone): Array<ProvinceCode> => {
  const spanish = areas.filter(({ country_code: code }) => code === country);
  const codes = new Set(spanish.map(({ province_code: code }) => code));
  const isEverywhere = spanish.some(({ type }) => type === "country");

  return provinces.flatMap(({ code }) => (isEverywhere || codes.has(code) ? [code] : []));
};

const isInStore = ({ rules }: z.infer<typeof StoredOption>) =>
  rules.every(
    ({ attribute, value }) =>
      (attribute !== "enabled_in_store" || value === "true") &&
      (attribute !== "is_return" || value === "false"),
  );

/** Reads an option that has one price and at most one amount from which it is free. */
function rateOf(option: z.infer<typeof StoredOption>, percent: number): Rate | undefined {
  const [base, ...otherBases] = option.prices.filter(({ price_rules: rules }) => !rules.length);
  const [free, ...otherSteps] = option.prices.filter(({ price_rules: rules }) => rules.length);
  const [rule, ...otherRules] = free?.price_rules ?? [];
  const isFreeStep =
    free?.amount === 0 && rule?.attribute === "item_total" && rule.operator === "gte";
  if (
    option.price_type !== "flat" ||
    !base ||
    otherBases.length + otherSteps.length + otherRules.length > 0 ||
    (free && !isFreeStep)
  ) {
    return undefined;
  }

  return {
    id: option.id,
    name: option.name,
    price: withTax(base.amount, percent),
    free_from: rule ? Number(rule.value) : null,
    is_example: option.metadata?.is_example ?? false,
  };
}

async function readTaxes(container: MedusaContainer): Promise<ReadonlyArray<ProvinceTax>> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "tax_region",
    fields: ["province_code", "tax_rates.name", "tax_rates.rate", "tax_rates.is_default"],
    filters: { country_code: country },
  });
  const rates = new Map(
    z
      .array(StoredTaxRegion)
      .parse(data)
      .map((region) => [
        region.province_code ?? country,
        region.tax_rates.find(({ is_default: isDefault }) => isDefault),
      ]),
  );

  return provinces.map(({ code }) => {
    const rate = rates.get(code) ?? rates.get(country);

    return { province: code, name: rate?.name ?? "No tax", percent: rate?.rate ?? 0 };
  });
}

/** Reads what an Operator decides about the checkout, from the rows that Medusa charges with. */
export async function readCheckout(container: MedusaContainer): Promise<Checkout> {
  const [{ data }, taxes, untaxed, { pause }] = await Promise.all([
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "fulfillment_set",
      fields: [
        "id",
        "type",
        "location.id",
        "location.metadata",
        "location.address.*",
        "service_zones.id",
        "service_zones.name",
        "service_zones.geo_zones.*",
        "service_zones.shipping_options.*",
        "service_zones.shipping_options.rules.*",
        "service_zones.shipping_options.prices.*",
        "service_zones.shipping_options.prices.price_rules.*",
      ],
    }),
    readTaxes(container),
    readUntaxed(container),
    readPause(container),
  ]);
  const sets = z.array(StoredSet).parse(data);
  const shipping = sets.find(({ type }) => type === "shipping");
  if (!shipping) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No location sends Orders yet. Run the migrations, which create one.",
    );
  }
  const pickupSet = sets.find(({ type }) => type === "pickup");
  const pickupZone = pickupSet?.service_zones.find((zone) => zone.shipping_options.length > 0);
  const collect = pickupZone?.shipping_options[0];
  const address = pickupSet?.location.address;

  const zones = shipping.service_zones
    .toSorted((one, other) => one.name.localeCompare(other.name, "es"))
    .map((zone) => {
      const codes = provincesOf(zone);
      const percent = zoneTax({ provinces: codes }, taxes)?.percent ?? 0;
      const options = zone.shipping_options.filter(isInStore);

      return { zone, codes, options, rates: options.map((option) => rateOf(option, percent)) };
    });

  const content = {
    currency_code: CURRENCY,
    settings: {
      zones: zones.map(({ zone, codes, rates }) => ({
        id: zone.id,
        name: zone.name,
        provinces: codes,
        rates: rates.filter((rate) => rate !== undefined),
      })),
      pickup:
        pickupSet && collect
          ? {
              is_offered: isInStore(collect),
              name: collect.name,
              address: address?.address_1
                ? {
                    street: address.address_1,
                    postal_code: address.postal_code ?? "",
                    city: address.city ?? "",
                  }
                : null,
              opening_hours: pickupSet.location.metadata?.opening_hours ?? "",
            }
          : null,
      pause,
    },
    taxes,
    untaxed,
    pickup_provinces: pickupZone ? provincesOf(pickupZone) : [],
    other_options: zones.flatMap(({ zone, options, rates }) =>
      options.flatMap(({ name }, index) => (rates[index] ? [] : [`${name} (${zone.name})`])),
    ),
  };

  return {
    response: {
      revision: createHash("sha256").update(JSON.stringify(content)).digest("base64url"),
      ...content,
    },
    stored: {
      shippingSetId: shipping.id,
      zones: shipping.service_zones,
      pickup:
        pickupSet && collect
          ? { optionId: collect.id, locationId: pickupSet.location.id }
          : undefined,
    },
  };
}

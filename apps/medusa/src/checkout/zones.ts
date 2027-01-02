import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { country, provinces } from "@mze-store/territory/spain";
import type { ProvinceCode } from "@mze-store/territory/spain";

export const AreaSchema = z.object({
  id: z.string(),
  type: z.string(),
  country_code: z.string(),
  province_code: z.string().nullish(),
});

const StoredZone = z.object({
  id: z.string(),
  name: z.string(),
  geo_zones: z.array(AreaSchema),
});

/** A place where the shop delivers, with the name that an Operator gave it. */
export interface DeliveryZone {
  readonly id: string;
  readonly name: string;
  readonly provinces: ReadonlyArray<ProvinceCode>;
}

/** An area without a Province is the whole country, so it covers each of them. */
export const provincesOf = (areas: ReadonlyArray<z.infer<typeof AreaSchema>>) => {
  const spanish = areas.filter(({ country_code: code }) => code === country);
  const codes = new Set(spanish.map(({ province_code: code }) => code));
  const isEverywhere = spanish.some(({ type }) => type === "country");

  return provinces.flatMap(({ code }) => (isEverywhere || codes.has(code) ? [code] : []));
};

export const byName = (one: { readonly name: string }, other: { readonly name: string }) =>
  one.name.localeCompare(other.name, "es");

/** Where the shop delivers, in the order of the checkout page. */
export async function readDeliveryZones(
  container: MedusaContainer,
): Promise<ReadonlyArray<DeliveryZone>> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "service_zone",
    fields: ["id", "name", "geo_zones.*"],
    filters: { fulfillment_set: { type: "shipping" } },
  });

  return z
    .array(StoredZone)
    .parse(data)
    .toSorted(byName)
    .map(({ id, name, geo_zones: areas }) => ({ id, name, provinces: provincesOf(areas) }));
}

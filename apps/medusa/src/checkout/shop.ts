import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

const Text = z.string().nullish();
export const AddressSchema = z.object({
  address_1: Text,
  address_2: Text,
  postal_code: Text,
  city: Text,
});

const Origin = z.object({
  service_zone: z.object({
    fulfillment_set: z.object({
      type: z.string(),
      location: z.object({
        address: AddressSchema.nullish(),
        metadata: z.object({ opening_hours: z.string().optional() }).nullish(),
      }),
    }),
  }),
});

const joined = (parts: ReadonlyArray<string | null | undefined>, separator: string) =>
  parts.filter(Boolean).join(separator);

/** The street and everything else until the door. */
export const streetOf = (address: z.infer<typeof AddressSchema> | null | undefined): string =>
  joined([address?.address_1, address?.address_2], ", ");

/** An address as people write it, one entry for each line. */
export const addressLines = (
  name: string,
  address: z.infer<typeof AddressSchema> | null | undefined,
) => [name, streetOf(address), joined([address?.postal_code, address?.city], " ")].filter(Boolean);

const Sender = z.object({
  location: z.object({ address: AddressSchema.extend({ phone: Text }).nullish() }),
});

/** Where the Parcels of the shop leave from, with its telephone. */
export async function readSender(container: MedusaContainer) {
  const {
    data: [set],
  } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "fulfillment_set",
    fields: ["location.address.*"],
    filters: { type: "shipping" },
  });

  return Sender.parse(set).location.address;
}

/** Where the shop is and when it is open, when a Shipping Option is a pickup. Nothing for a delivery. */
export async function readShop(
  container: MedusaContainer,
  shippingOptionId: string,
): Promise<ReadonlyArray<string> | undefined> {
  const {
    data: [option],
  } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "shipping_option",
    fields: [
      "service_zone.fulfillment_set.type",
      "service_zone.fulfillment_set.location.metadata",
      "service_zone.fulfillment_set.location.address.*",
    ],
    filters: { id: shippingOptionId },
    // An Operator can delete a zone while its Orders are on their way.
    withDeleted: true,
  });
  const { type, location } = Origin.parse(option).service_zone.fulfillment_set;

  const hours = location.metadata?.opening_hours?.split("\n").filter(Boolean) ?? [];

  return type === "pickup"
    ? [...addressLines("MIZONA ECOLÓGICA", location.address), ...hours]
    : undefined;
}

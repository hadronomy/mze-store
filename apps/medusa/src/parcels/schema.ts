import { z } from "@medusajs/framework/zod";
import { Known } from "./known";

/** What the sticker on the box says. Nothing when the box has none. */
export const SaidLabelSchema = z.strictObject({
  carrier: z.enum(Known.list.map(({ id }) => id)),
  number: z.string(),
});
export type SaidLabel = z.infer<typeof SaidLabelSchema>;

/**
 * Everything of these Orders that is still in the shop goes in one Parcel. It goes to the address of
 * the first one.
 */
export const PackSchema = z.strictObject({
  order_ids: z.array(z.string()).min(1),
  label: SaidLabelSchema.nullable(),
});
export type Pack = z.infer<typeof PackSchema>;

export const ChangeLabelSchema = z.strictObject({ label: SaidLabelSchema });
export type ChangeLabel = z.infer<typeof ChangeLabelSchema>;

/** Some Parcels that the Carrier took, or that arrived. */
export const ParcelIdsSchema = z.strictObject({ ids: z.array(z.string()).min(1) });
export type ParcelIds = z.infer<typeof ParcelIdsSchema>;

import { z } from "@medusajs/framework/zod";
import { Known } from "./known";

/** What the sticker on the box says. Nothing when the box has none. */
export const SaidLabelSchema = z.strictObject({
  carrier: z.enum(Known.list.map(({ id }) => id)),
  number: z.string(),
});
export type SaidLabel = z.infer<typeof SaidLabelSchema>;

/** Everything of the Order that is still in the shop goes in one Parcel. */
export const PackSchema = z.strictObject({
  order_id: z.string(),
  label: SaidLabelSchema.nullable(),
});
export type Pack = z.infer<typeof PackSchema>;

export const ChangeLabelSchema = z.strictObject({ label: SaidLabelSchema });
export type ChangeLabel = z.infer<typeof ChangeLabelSchema>;

/** The Parcels that the Carrier took from the shop. */
export const TakenSchema = z.strictObject({ ids: z.array(z.string()).min(1) });
export type Taken = z.infer<typeof TakenSchema>;

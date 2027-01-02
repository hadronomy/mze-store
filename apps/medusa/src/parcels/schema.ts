import { z } from "@medusajs/framework/zod";
import { Labels } from "@mze-store/carriers";
import { Known } from "./known";

/** What the sticker on the box says. Nothing when the box has none. */
export const SaidLabelSchema = z.strictObject({
  carrier: z.enum(Known.list.map(({ id }) => id)),
  number: z.string(),
});
export type SaidLabel = z.infer<typeof SaidLabelSchema>;

/** A label that the Carrier makes now. */
export const NewLabelSchema = z.strictObject({
  carrier: z.enum(Known.list.map(({ id }) => id)),
  /** The code of the Carrier Service. */
  service: z.string(),
  /** The weight of each box, in grams. */
  boxes: z.array(z.int().min(1).max(100_000)).min(1).max(20),
});
export type NewLabel = z.infer<typeof NewLabelSchema>;

/** The number of a sticker that is on the box already, or a label that does not exist yet. */
const LabelSchema = z.union([SaidLabelSchema, NewLabelSchema]);

/** What is in the printer, and the first free place on it, from 0. */
export const SheetSchema = z.strictObject({
  paper: z.enum(Labels.Paper.literals),
  place: z.int().min(0).max(2),
});
export type Sheet = z.infer<typeof SheetSchema>;

/**
 * Everything of these Orders that is still in the shop goes in one Parcel. It goes to the address of
 * the first one.
 */
export const PackSchema = z.strictObject({
  order_ids: z.array(z.string()).min(1),
  label: LabelSchema.nullable(),
});
export type Pack = z.infer<typeof PackSchema>;

export const ChangeLabelSchema = z.strictObject({ label: LabelSchema });
export type ChangeLabel = z.infer<typeof ChangeLabelSchema>;

/** Some Parcels that the Carrier took, or that arrived. */
export const ParcelIdsSchema = z.strictObject({ ids: z.array(z.string()).min(1) });
export type ParcelIds = z.infer<typeof ParcelIdsSchema>;

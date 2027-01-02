import { z } from "@medusajs/framework/zod";

export const ChooseCarrierSchema = z.strictObject({
  /** Nothing when the shop proposes nobody for this place. */
  choice: z.strictObject({ carrier: z.string(), service: z.string() }).nullable(),
});
export type ChooseCarrier = z.infer<typeof ChooseCarrierSchema>;

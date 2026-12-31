import { z } from "@medusajs/framework/zod";

/** The parcel to write about again, or nothing for the Order Confirmation. */
export const SendOrderEmailSchema = z.strictObject({ fulfillment_id: z.string().optional() });
export type SendOrderEmail = z.infer<typeof SendOrderEmailSchema>;

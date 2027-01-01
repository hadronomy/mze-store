import { z } from "@medusajs/framework/zod";

/** The record that an Operator does not want to wait for. */
export const TryAgainSchema = z.strictObject({ record_id: z.string() });
export type TryAgain = z.infer<typeof TryAgainSchema>;

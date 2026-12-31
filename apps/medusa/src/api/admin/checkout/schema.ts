import { z } from "@medusajs/framework/zod";
import { CheckoutSettingsSchema } from "~/checkout/settings";

export const SaveCheckoutSchema = z.strictObject({
  /** The version that the Operator changed. */
  revision: z.string(),
  settings: CheckoutSettingsSchema,
});
export type SaveCheckout = z.infer<typeof SaveCheckoutSchema>;

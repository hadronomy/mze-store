import { z } from "@medusajs/framework/zod";

export const EnterShopSchema = z.strictObject({
  /** What the Account service signed for this Shopper, not older than one minute. */
  proof: z.string().min(1).max(4096),
});
export type EnterShop = z.infer<typeof EnterShopSchema>;

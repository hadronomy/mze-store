import { z } from "@medusajs/framework/zod";

export const PublishSchema = z.strictObject({
  product_ids: z.array(z.string()).min(1).max(1000),
});
export type Publish = z.infer<typeof PublishSchema>;

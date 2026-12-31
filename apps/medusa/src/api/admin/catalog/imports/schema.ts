import { z } from "@medusajs/framework/zod";
import { CatalogFilterSchema } from "~/api/admin/catalog/schema";

export const StartCatalogImportSchema = z.strictObject({
  /**
   * What an Operator agrees with. A Price Proposal names the price that the
   * Operator saw, and `null` takes the price away. A Product leaves the shop.
   */
  approve: z
    .array(
      z.union([
        z.strictObject({ variant_id: z.string().min(1), price: z.number().positive().nullable() }),
        z.strictObject({ product_id: z.string().min(1) }),
      ]),
    )
    .default([]),
});
export type StartCatalogImport = z.infer<typeof StartCatalogImportSchema>;

export const CatalogLogQuerySchema = CatalogFilterSchema.extend({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  offset: z.coerce.number().int().min(0).default(0),
});
export type CatalogLogQuery = z.infer<typeof CatalogLogQuerySchema>;

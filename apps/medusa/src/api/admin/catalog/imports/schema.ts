import { z } from "@medusajs/framework/zod";
import { CatalogFilterSchema } from "~/api/admin/catalog/schema";

export const StartCatalogImportSchema = z.strictObject({
  /**
   * The Price Proposals to approve. Each one names the price that the Operator
   * saw, and `null` takes the price away.
   */
  approve: z
    .array(
      z.strictObject({ variant_id: z.string().min(1), price: z.number().positive().nullable() }),
    )
    .default([]),
});
export type StartCatalogImport = z.infer<typeof StartCatalogImportSchema>;

export const CatalogLogQuerySchema = CatalogFilterSchema.extend({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  offset: z.coerce.number().int().min(0).default(0),
});
export type CatalogLogQuery = z.infer<typeof CatalogLogQuerySchema>;

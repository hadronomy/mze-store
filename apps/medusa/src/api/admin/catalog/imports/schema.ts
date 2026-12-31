import { z } from "@medusajs/framework/zod";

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

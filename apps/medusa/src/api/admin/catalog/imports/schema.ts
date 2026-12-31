import { z } from "@medusajs/framework/zod";

export const StartCatalogImportSchema = z.strictObject({
  /** The IDs of the waiting Variants to put on sale. */
  approve: z.array(z.string().min(1)).default([]),
});
export type StartCatalogImport = z.infer<typeof StartCatalogImportSchema>;

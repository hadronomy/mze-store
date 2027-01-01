import { z } from "@medusajs/framework/zod";
import { readTaxId } from "@mze-store/territory/spain/tax-id";

const TaxId = z
  .string()
  .trim()
  .transform((text, context) => {
    const taxId = readTaxId(text);
    if (text !== "" && taxId === undefined) {
      context.addIssue("This is no tax ID of Spain.");
    }

    return taxId;
  });

/**
 * The metadata of a billing address. Medusa has no place for the tax ID of a
 * Shopper, so the Storefront writes it here as `tax_id`.
 *
 * It is optional. Odoo makes a *factura completa* with one, and a *factura
 * simplificada* without.
 */
export const BuyerMetadataSchema = z.object({ tax_id: TaxId.nullish() }).nullish();

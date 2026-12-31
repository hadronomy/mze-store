import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { readCatalogProduct } from "~/catalog/overview";
import type { CatalogProductResponse } from "~/api/admin/catalog/types";

/** What one Product needs, and which of its prices wait. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<CatalogProductResponse>,
): Promise<void> {
  const product = await readCatalogProduct(req.scope, req.params["id"] ?? "");
  if (!product) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This Product does not exist.");
  }

  res.status(200).json(product);
}

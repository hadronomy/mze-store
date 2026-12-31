import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { previewImport } from "~/catalog/preview";
import type { PreviewResponse } from "~/api/admin/catalog/types";

/** Reads Odoo and says what an import would change. It writes nothing. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<PreviewResponse>,
): Promise<void> {
  res.status(200).json(await previewImport(req.scope));
}

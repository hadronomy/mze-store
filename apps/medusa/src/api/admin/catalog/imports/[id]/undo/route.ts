import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { StartedImportResponse } from "~/api/admin/catalog/types";
import { importCatalogWorkflow } from "~/workflows/import-catalog";

/** Takes the latest import back, in the background. The next import brings the version of Odoo again. */
export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<StartedImportResponse>,
): Promise<void> {
  const { result } = await importCatalogWorkflow(req.scope).run({
    input: {
      operatorId: req.auth_context.actor_id,
      approve: [],
      undoes: req.params["id"] ?? "",
    },
  });

  res.status(202).json({ catalog_import: { id: result.id } });
}

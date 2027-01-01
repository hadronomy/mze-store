import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { StartedImportResponse } from "~/api/admin/catalog/types";
import { importCatalogWorkflow } from "~/workflows/import-catalog";
import { saveAttributeRolesWorkflow } from "~/workflows/save-attribute-roles";
import type { SaveAttributeRoles } from "./schema";

/** Saves the Attribute Roles of some Odoo Products, and starts the import that follows them. */
export async function POST(
  req: AuthenticatedMedusaRequest<SaveAttributeRoles>,
  res: MedusaResponse<StartedImportResponse>,
): Promise<void> {
  await saveAttributeRolesWorkflow(req.scope).run({
    input: req.validatedBody.decisions.map(({ odoo_key: key, roles }) => ({ key, roles })),
  });
  const { result } = await importCatalogWorkflow(req.scope).run({
    input: {
      operatorId: req.auth_context.actor_id,
      approve: [],
      undoes: null,
      needsNewRead: true,
    },
  });

  res.status(202).json({ catalog_import: { id: result.id } });
}

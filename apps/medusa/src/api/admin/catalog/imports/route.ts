import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import type { CatalogImportRecord } from "~/modules/catalog/service";
import { importCatalogWorkflow } from "~/workflows/import-catalog";

/** Starts an import in the background. A second request returns the import that runs already. */
export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<{ catalog_import: CatalogImportRecord }>,
): Promise<void> {
  const { result } = await importCatalogWorkflow(req.scope).run({
    input: { operatorId: req.auth_context.actor_id },
  });

  res.status(202).json({ catalog_import: result });
}

/** The latest import, running or finished. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<{ catalog_import: CatalogImportRecord | null }>,
): Promise<void> {
  const catalog = req.scope.resolve<CatalogModuleService>(CATALOG_MODULE);

  res.status(200).json({ catalog_import: await catalog.latestImport() });
}

import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readFilter } from "~/catalog/filter";
import { readLog } from "~/catalog/log";
import type { LogResponse, StartedImportResponse } from "~/api/admin/catalog/types";
import type { CatalogLogQuery, StartCatalogImport } from "./schema";
import { importCatalogWorkflow } from "~/workflows/import-catalog";

/**
 * Starts an import in the background. A second request returns the import that
 * runs already. With `approve`, the import also does what waited for an Operator.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<StartCatalogImport>,
  res: MedusaResponse<StartedImportResponse>,
): Promise<void> {
  const { result } = await importCatalogWorkflow(req.scope).run({
    input: {
      operatorId: req.auth_context.actor_id,
      approve: req.validatedBody.approve,
      undoes: null,
    },
  });

  res.status(202).json({ catalog_import: { id: result.id } });
}

const MOST_PRODUCTS = 20;

/** The log: what each import changed, the newest first. */
export async function GET(
  req: AuthenticatedMedusaRequest<never, CatalogLogQuery>,
  res: MedusaResponse<LogResponse>,
): Promise<void> {
  const { limit, offset, ...query } = req.validatedQuery;
  const filter = await readFilter(req.scope, query);

  res
    .status(200)
    .json(await readLog(req.scope, { filter, limit, offset, products: MOST_PRODUCTS }));
}

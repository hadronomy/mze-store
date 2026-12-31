import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { describeImports } from "~/catalog/log";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import type { LogEntry } from "~/api/admin/catalog/types";

/** One import with every Product that it changed. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<{ catalog_import: LogEntry }>,
): Promise<void> {
  const catalog = req.scope.resolve<CatalogModuleService>(CATALOG_MODULE);
  const stored = await catalog.listCatalogImports({ id: req.params["id"] ?? "" });
  const [entry] = await describeImports(req.scope, stored, { products: Infinity });
  if (!entry) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This import does not exist.");
  }

  res.status(200).json({ catalog_import: entry });
}

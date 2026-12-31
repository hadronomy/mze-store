import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import type { CatalogFilterQuery } from "~/api/admin/catalog/schema";
import { readFilter } from "~/catalog/filter";
import { describeImports } from "~/catalog/log";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import type { LogEntry } from "~/api/admin/catalog/types";

/** One import with every Product that it changed, or with all that match the filters. */
export async function GET(
  req: AuthenticatedMedusaRequest<never, CatalogFilterQuery>,
  res: MedusaResponse<{ catalog_import: LogEntry }>,
): Promise<void> {
  const catalog = req.scope.resolve<CatalogModuleService>(CATALOG_MODULE);
  const filter = await readFilter(req.scope, req.validatedQuery);
  const stored = await catalog.findImport(req.params["id"] ?? "", filter);
  const [entry] = stored
    ? await describeImports(req.scope, [stored], { filter, products: Infinity })
    : [];
  if (!entry) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No import has this ID and matches the filters.",
    );
  }

  res.status(200).json({ catalog_import: entry });
}

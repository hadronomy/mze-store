import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import type { LatestImportResponse } from "~/api/admin/catalog/types";

/** How the latest import goes. It reads one row, so a page can ask every second. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<LatestImportResponse>,
): Promise<void> {
  const latest = await req.scope.resolve<CatalogModuleService>(CATALOG_MODULE).latestImport();

  res.status(200).json({
    catalog_import: latest && {
      id: latest.id,
      state: latest.state,
      undoes: latest.undoes,
      is_automatic: latest.started_by === null,
      started_at: latest.created_at.toISOString(),
      created: latest.created,
      updated: latest.updated,
      unchanged: latest.unchanged,
      skipped: latest.skipped,
      problems: latest.problems,
      error: latest.error,
    },
  });
}

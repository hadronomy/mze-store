import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readFilter } from "~/catalog/filter";
import { readOverview } from "~/catalog/overview";
import type { CatalogFilterQuery } from "./schema";
import type { OverviewResponse } from "./types";

/** What waits for an Operator, and what to correct in Odoo. */
export async function GET(
  req: AuthenticatedMedusaRequest<never, CatalogFilterQuery>,
  res: MedusaResponse<OverviewResponse>,
): Promise<void> {
  res
    .status(200)
    .json(await readOverview(req.scope, await readFilter(req.scope, req.validatedQuery)));
}

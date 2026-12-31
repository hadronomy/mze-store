import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readOverview } from "~/catalog/overview";
import type { OverviewResponse } from "./types";

/** What waits for an Operator, and how the latest import went. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<OverviewResponse>,
): Promise<void> {
  res.status(200).json(await readOverview(req.scope));
}

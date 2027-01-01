import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readOdoo } from "~/odoo/overview";
import { bringStockSoon } from "~/stock/signal";
import { keepBackWorkflow } from "~/workflows/keep-back";
import type { KeepBack } from "~/api/admin/odoo/schema";
import type { OdooResponse } from "~/api/admin/odoo/types";

/** Decides how many pieces of each Variant stay for the till. The shop sells by the new number before this answers. */
export async function POST(
  req: AuthenticatedMedusaRequest<KeepBack>,
  res: MedusaResponse<OdooResponse>,
): Promise<void> {
  await keepBackWorkflow(req.scope).run({ input: req.validatedBody.keep_back });
  await bringStockSoon(req.scope);

  res.status(200).json(await readOdoo(req.scope));
}

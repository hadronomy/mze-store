import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { tell } from "~/access/activity";
import { grantOf, passOf } from "~/access/guard";
import { readAccess } from "~/access/overview";
import { changeAccess } from "~/access/shop";
import type { UndoPolicy } from "~/api/admin/access/schema";
import type { AccessResponse } from "~/access/types";
import { savePolicy } from "~/workflows/change-access";

/** Puts the version before back, as a new version. */
export async function POST(
  req: MedusaRequest<UndoPolicy>,
  res: MedusaResponse<AccessResponse>,
): Promise<void> {
  const { who, role } = passOf(req);
  const detail = await savePolicy(req.scope, grantOf(req, changeAccess), {
    version: req.validatedBody.version,
    by: { id: who.id, role },
  });
  tell(req, detail);

  res.json(await readAccess(req.scope));
}

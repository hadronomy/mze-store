import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { tell } from "~/access/activity";
import { grantOf, passOf } from "~/access/guard";
import { readAccess } from "~/access/overview";
import { changeAccess } from "~/access/shop";
import { savePolicy } from "~/workflows/change-access";
import type { SavePolicy } from "./schema";
import type { AccessResponse } from "~/access/types";

export async function GET(req: MedusaRequest, res: MedusaResponse<AccessResponse>): Promise<void> {
  res.json(await readAccess(req.scope));
}

/** Saves what each Operator Group can do from now on. */
export async function POST(
  req: MedusaRequest<SavePolicy>,
  res: MedusaResponse<AccessResponse>,
): Promise<void> {
  const { who, role } = passOf(req);
  const detail = await savePolicy(req.scope, grantOf(req, changeAccess), {
    ...req.validatedBody,
    by: { id: who.id, role },
  });
  tell(req, detail);

  res.json(await readAccess(req.scope));
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { tell } from "~/access/activity";
import { grantOf, passOf } from "~/access/guard";
import { readAccess } from "~/access/overview";
import { changeAccess } from "~/access/shop";
import type { ChangeProgram } from "~/api/admin/access/schema";
import type { AccessResponse } from "~/access/types";
import { changeProgram, endProgram } from "~/workflows/change-access";

/** Changes what a Program can do, and until when. */
export async function POST(
  req: MedusaRequest<ChangeProgram>,
  res: MedusaResponse<AccessResponse>,
): Promise<void> {
  const { who, role } = passOf(req);
  const { name, abilities } = await changeProgram(req.scope, grantOf(req, changeAccess), {
    ...req.validatedBody,
    id: req.params["id"] ?? "",
    by: { id: who.id, role },
  });
  tell(req, {
    what: "program-changed",
    program: name,
    abilities,
    until: req.validatedBody.until.toISOString(),
  });

  res.json(await readAccess(req.scope));
}

/** Ends the key at once. */
export async function DELETE(
  req: MedusaRequest,
  res: MedusaResponse<AccessResponse>,
): Promise<void> {
  const { who } = passOf(req);
  const { name } = await endProgram(req.scope, grantOf(req, changeAccess), {
    id: req.params["id"] ?? "",
    by: who.id,
  });
  tell(req, { what: "program-ended", program: name });

  res.json(await readAccess(req.scope));
}

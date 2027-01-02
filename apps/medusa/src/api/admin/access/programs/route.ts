import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { tell } from "~/access/activity";
import { grantOf, passOf } from "~/access/guard";
import { readAccess } from "~/access/overview";
import { changeAccess } from "~/access/shop";
import type { MakeProgram } from "~/api/admin/access/schema";
import type { NewProgramResponse } from "~/access/types";
import { makeProgram } from "~/workflows/change-access";

/** Makes a key for a Program, with its own Abilities and an end. */
export async function POST(
  req: MedusaRequest<MakeProgram>,
  res: MedusaResponse<NewProgramResponse>,
): Promise<void> {
  const { who, role } = passOf(req);
  const { name, until } = req.validatedBody;
  const made = await makeProgram(req.scope, grantOf(req, changeAccess), {
    ...req.validatedBody,
    by: { id: who.id, role },
  });
  tell(req, {
    what: "program-made",
    program: name,
    abilities: made.abilities,
    until: until.toISOString(),
  });

  res.status(201).json({ id: made.id, token: made.token, access: await readAccess(req.scope) });
}

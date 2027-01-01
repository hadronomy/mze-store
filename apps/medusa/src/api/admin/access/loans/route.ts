import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { tell } from "~/access/activity";
import { grantOf, passOf } from "~/access/guard";
import { readAccess } from "~/access/overview";
import { changeAccess } from "~/access/shop";
import type { Lend } from "~/api/admin/access/schema";
import type { AccessResponse } from "~/access/types";
import { lend } from "~/workflows/change-access";

/** Gives one person an Ability for a short time. */
export async function POST(
  req: MedusaRequest<Lend>,
  res: MedusaResponse<AccessResponse>,
): Promise<void> {
  const { who, role } = passOf(req);
  const { user_id: userId, ability, until } = req.validatedBody;
  await lend(req.scope, grantOf(req, changeAccess), {
    userId,
    ability,
    until,
    by: { id: who.id, role },
  });
  const user = await req.scope.resolve(Modules.USER).retrieveUser(userId);
  tell(req, {
    what: "lent",
    person: [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email,
    ability,
    until: until.toISOString(),
  });

  res.json(await readAccess(req.scope));
}

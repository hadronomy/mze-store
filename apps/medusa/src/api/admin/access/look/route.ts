import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { passOf } from "~/access/guard";
import { keepLook } from "~/access/session";
import { changeAccess } from "~/access/shop";
import type { Look } from "~/api/admin/access/schema";

/** Looks at the admin as an Operator Group sees it, or stops. Until then, this browser can change nothing. */
export function POST(req: MedusaRequest<Look>, res: MedusaResponse<Look>): void {
  const { who, role, policy } = passOf(req);
  const { group } = req.validatedBody;
  if (!role.includes(changeAccess.id)) {
    throw new MedusaError(MedusaError.Types.FORBIDDEN, `You do not have “${changeAccess.title}”.`);
  }
  if (group !== null && policy.groups[group] === undefined) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `The Access Policy has no ${group}.`);
  }
  keepLook(req, who.id, group);

  res.json({ group });
}

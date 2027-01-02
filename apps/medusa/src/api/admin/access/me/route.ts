import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { passOf } from "~/access/guard";
import type { MyAccessResponse } from "~/access/types";

/** Says what the Operator who asks can do. */
export function GET(req: MedusaRequest, res: MedusaResponse<MyAccessResponse>): void {
  const { who, role, look } = passOf(req);

  res.json({
    name: who.name,
    groups: look === undefined ? who.holder.groups : [look],
    is_owner: who.isOwner,
    abilities: role,
    look: look ?? null,
  });
}

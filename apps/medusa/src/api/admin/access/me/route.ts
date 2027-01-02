import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { passOf } from "~/access/guard";
import type { MyAccessResponse } from "~/api/admin/access/types";

/** Says what the Operator who asks can do. */
export function GET(req: MedusaRequest, res: MedusaResponse<MyAccessResponse>): void {
  const { who, role } = passOf(req);

  res.json({
    name: who.name,
    groups: who.holder.groups,
    is_owner: who.isOwner,
    abilities: role,
  });
}

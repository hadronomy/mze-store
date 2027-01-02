import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { tell } from "~/access/activity";
import { grantOf } from "~/access/guard";
import { readAccess } from "~/access/overview";
import { changeAccess } from "~/access/shop";
import type { AccessResponse } from "~/access/types";
import { endLoan } from "~/workflows/change-access";

/** Ends a Loan before its time. */
export async function DELETE(
  req: MedusaRequest,
  res: MedusaResponse<AccessResponse>,
): Promise<void> {
  const loan = await endLoan(req.scope, grantOf(req, changeAccess), req.params["id"] ?? "");
  const user = await req.scope.resolve(Modules.USER).retrieveUser(loan.user_id);
  tell(req, {
    what: "loan-ended",
    person: [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email,
    ability: loan.ability,
  });

  res.json(await readAccess(req.scope));
}

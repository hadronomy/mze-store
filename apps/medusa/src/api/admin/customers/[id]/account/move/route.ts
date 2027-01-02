import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { tell } from "~/access/activity";
import { helpIn } from "~/api/admin/customers/[id]/account/help";
import type { MoveAccount } from "~/api/admin/customers/[id]/account/schema";
import type { AccountResponse } from "~/api/admin/customers/[id]/account/types";

/** Asks to move the Account to a new email. Both mailboxes decide, and it takes three days. */
export async function POST(
  req: MedusaRequest<MoveAccount>,
  res: MedusaResponse<AccountResponse>,
): Promise<void> {
  const { email, known_by: knownBy } = req.validatedBody;
  const response = await helpIn(req, { does: "move", email });
  tell(req, { what: "account-move", known_by: knownBy });

  res.json(response);
}

/** Takes the move back. */
export async function DELETE(
  req: MedusaRequest,
  res: MedusaResponse<AccountResponse>,
): Promise<void> {
  res.json(await helpIn(req, { does: "move/cancel" }));
}

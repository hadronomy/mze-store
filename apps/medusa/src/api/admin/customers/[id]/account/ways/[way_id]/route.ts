import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { helpIn } from "~/api/admin/customers/[id]/account/help";
import type { AccountResponse } from "~/api/admin/customers/[id]/account/types";

/** Takes a provider or a passkey away. The Sign-in Code still works. */
export async function DELETE(
  req: MedusaRequest,
  res: MedusaResponse<AccountResponse>,
): Promise<void> {
  res.json(await helpIn(req, { does: "remove", way: req.params["way_id"] ?? "" }));
}

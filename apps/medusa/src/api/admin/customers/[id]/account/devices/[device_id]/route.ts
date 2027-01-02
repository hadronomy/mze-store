import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { helpIn } from "~/api/admin/customers/[id]/account/help";
import type { AccountResponse } from "~/api/admin/customers/[id]/account/types";

/** Closes the Account on one device. */
export async function DELETE(
  req: MedusaRequest,
  res: MedusaResponse<AccountResponse>,
): Promise<void> {
  res.json(await helpIn(req, { does: "close", device: req.params["device_id"] ?? "" }));
}

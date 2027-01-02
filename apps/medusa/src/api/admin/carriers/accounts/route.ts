import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readAccounts } from "~/carriers/accounts";
import type { CarrierAccountsResponse } from "~/carriers/types";

export async function GET(
  req: MedusaRequest,
  res: MedusaResponse<CarrierAccountsResponse>,
): Promise<void> {
  res.json(await readAccounts(req.scope));
}

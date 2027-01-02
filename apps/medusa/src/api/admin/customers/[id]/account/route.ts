import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { accountOf } from "~/account/customer";
import { readAccount } from "~/account/service";
import { messageOf } from "~/workflows/error-message";
import type { AccountResponse } from "./types";

/** How a Customer enters the shop. The page of the Customer must open also when nobody can say. */
export async function GET(req: MedusaRequest, res: MedusaResponse<AccountResponse>): Promise<void> {
  const accountId = await accountOf(req.scope, req.params["id"] ?? "");
  if (accountId === undefined) {
    res.json({ state: "none" });
    return;
  }
  try {
    res.json({ state: "known", account: await readAccount(accountId) });
  } catch (error) {
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Could not read the Account ${accountId}. ${messageOf(error)}`);
    res.json({ state: "silent" });
  }
}

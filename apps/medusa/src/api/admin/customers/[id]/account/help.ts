import type { MedusaRequest } from "@medusajs/framework/http";
import type { Help } from "~/account/service";
import { helpAccountWorkflow } from "~/workflows/help-account";
import type { AccountResponse } from "./types";

/** Helps the Customer of this address, and gives the card its new content. */
export async function helpIn(req: MedusaRequest, help: Help): Promise<AccountResponse> {
  const { result } = await helpAccountWorkflow(req.scope).run({
    input: { customerId: req.params["id"] ?? "", help },
  });

  return { state: "known", account: result };
}

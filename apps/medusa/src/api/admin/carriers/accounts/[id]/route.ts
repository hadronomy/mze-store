import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { carrierOf, closeTyped, readAccounts } from "~/carriers/accounts";
import type { CarrierAccountsResponse, SaveAccountResponse } from "~/carriers/types";
import { forgetCarrierAccountWorkflow } from "~/workflows/forget-carrier-account";
import { saveCarrierAccountWorkflow } from "~/workflows/save-carrier-account";
import type { SaveAccount } from "./schema";

const carrierIn = (req: MedusaRequest) => carrierOf(req.params["id"] ?? "");

/** Asks the Carrier, and saves the account when it says yes. A no is a good answer to this, and not an error. */
export async function POST(
  req: MedusaRequest<SaveAccount>,
  res: MedusaResponse<SaveAccountResponse>,
): Promise<void> {
  const { id, services: offered } = carrierIn(req);
  const { fields, services } = req.validatedBody;
  const { sealed, hasNewSecret } = await closeTyped(req.scope, id, fields);
  const { result: answer } = await saveCarrierAccountWorkflow(req.scope).run({
    input: {
      id,
      sealed,
      hasNewSecret,
      services: offered.flatMap(({ code }) => (services.includes(code) ? [code] : [])),
    },
  });

  res.json({ answer, ...(await readAccounts(req.scope)) });
}

export async function DELETE(
  req: MedusaRequest,
  res: MedusaResponse<CarrierAccountsResponse>,
): Promise<void> {
  await forgetCarrierAccountWorkflow(req.scope).run({ input: carrierIn(req).id });

  res.json(await readAccounts(req.scope));
}

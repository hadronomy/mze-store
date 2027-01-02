import type {
  AuthenticatedMedusaRequest,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { readPersonalData } from "~/erasure/overview";
import { readOpenErasure } from "~/erasure/requests";
import type { PersonalDataResponse } from "~/erasure/types";
import type { AskErasure } from "./schema";
import { askErasureWorkflow } from "~/workflows/ask-erasure";
import { stopErasureWorkflow } from "~/workflows/stop-erasure";

const customerIn = (req: MedusaRequest) => req.params["id"] ?? "";

/** What the shop has about this person, and how far an Erasure is. */
export async function GET(
  req: MedusaRequest,
  res: MedusaResponse<PersonalDataResponse>,
): Promise<void> {
  res.json(await readPersonalData(req.scope, customerIn(req)));
}

/** An Operator asks for somebody who wrote, or who stands at the counter. */
export async function POST(
  req: AuthenticatedMedusaRequest<AskErasure>,
  res: MedusaResponse<PersonalDataResponse>,
): Promise<void> {
  const customerId = customerIn(req);
  await askErasureWorkflow(req.scope).run({
    input: {
      customerId,
      operator: { id: req.auth_context.actor_id, email: req.validatedBody.email },
    },
  });
  res.json(await readPersonalData(req.scope, customerId));
}

export async function DELETE(
  req: MedusaRequest,
  res: MedusaResponse<PersonalDataResponse>,
): Promise<void> {
  const customerId = customerIn(req);
  const open = await readOpenErasure(req.scope, customerId);
  if (open === null) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "There is nothing to stop.");
  }
  await stopErasureWorkflow(req.scope).run({ input: open.id });
  res.json(await readPersonalData(req.scope, customerId));
}

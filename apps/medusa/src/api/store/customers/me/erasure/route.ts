import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { readOpenErasure } from "~/erasure/requests";
import type { OpenErasure } from "~/erasure/requests";
import { askErasureWorkflow } from "~/workflows/ask-erasure";
import { stopErasureWorkflow } from "~/workflows/stop-erasure";

export interface StoreErasureResponse {
  /** Nothing when nobody asked, or when it ended. */
  readonly erasure: OpenErasure | null;
}

const customerIn = (req: AuthenticatedMedusaRequest) => req.auth_context.actor_id;

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<StoreErasureResponse>,
): Promise<void> {
  res.json({ erasure: await readOpenErasure(req.scope, customerIn(req)) });
}

/** A Shopper asks the shop to forget them. A guest enters with a Sign-in Code first. */
export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<StoreErasureResponse>,
): Promise<void> {
  const customerId = customerIn(req);
  await askErasureWorkflow(req.scope).run({ input: { customerId } });
  res.json({ erasure: await readOpenErasure(req.scope, customerId) });
}

/** The Shopper changes their mind without the letter. */
export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<StoreErasureResponse>,
): Promise<void> {
  const open = await readOpenErasure(req.scope, customerIn(req));
  if (open === null) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "There is nothing to stop.");
  }
  await stopErasureWorkflow(req.scope).run({ input: open.id });
  res.json({ erasure: null });
}

import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readBoard } from "~/parcels/read";
import { takeParcels } from "~/parcels/taken";
import type { ParcelsResponse } from "~/parcels/types";
import type { Taken } from "~/parcels/schema";

/** The Carrier took these Parcels from the shop. */
export async function POST(
  req: AuthenticatedMedusaRequest<Taken>,
  res: MedusaResponse<ParcelsResponse>,
): Promise<void> {
  await takeParcels(req.scope, req.validatedBody.ids, req.auth_context.actor_id);

  res.json(await readBoard(req.scope));
}

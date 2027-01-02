import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readBoard } from "~/parcels/read";
import type { PackedResponse, ParcelsResponse } from "~/parcels/types";
import { packParcelWorkflow } from "~/workflows/pack-parcel";
import type { Pack } from "~/parcels/schema";

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<ParcelsResponse>,
): Promise<void> {
  res.json(await readBoard(req.scope));
}

/** Packs what is left of an Order, or of several Orders of one person. */
export async function POST(
  req: AuthenticatedMedusaRequest<Pack>,
  res: MedusaResponse<PackedResponse>,
): Promise<void> {
  const { result } = await packParcelWorkflow(req.scope).run({
    input: { ...req.validatedBody, operatorId: req.auth_context.actor_id },
  });

  res.json({ ...(await readBoard(req.scope)), ...result, kept: null });
}

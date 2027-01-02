import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readBoard } from "~/parcels/read";
import type { ParcelsResponse } from "~/parcels/types";
import { changeLabelWorkflow } from "~/workflows/pack-parcel";
import type { ChangeLabel } from "~/parcels/schema";

/** Gives a Parcel its number, or corrects it. */
export async function POST(
  req: AuthenticatedMedusaRequest<ChangeLabel>,
  res: MedusaResponse<ParcelsResponse>,
): Promise<void> {
  await changeLabelWorkflow(req.scope).run({
    input: { parcelId: req.params["id"] ?? "", label: req.validatedBody.label },
  });

  res.json(await readBoard(req.scope));
}

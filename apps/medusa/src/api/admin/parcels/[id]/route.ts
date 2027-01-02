import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { unpackParcel } from "~/parcels/moves";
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

/** Takes a Parcel apart again. */
export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<ParcelsResponse>,
): Promise<void> {
  await unpackParcel(req.scope, req.params["id"] ?? "");

  res.json(await readBoard(req.scope));
}

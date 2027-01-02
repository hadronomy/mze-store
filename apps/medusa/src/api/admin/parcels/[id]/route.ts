import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { unpackParcel } from "~/parcels/moves";
import { readBoard } from "~/parcels/read";
import type { PackedResponse, UnpackedResponse } from "~/parcels/types";
import { changeLabelWorkflow } from "~/workflows/pack-parcel";
import type { ChangeLabel } from "~/parcels/schema";

/** Gives a Parcel its number, a better one, or a new label. */
export async function POST(
  req: AuthenticatedMedusaRequest<ChangeLabel>,
  res: MedusaResponse<PackedResponse>,
): Promise<void> {
  const parcelId = req.params["id"] ?? "";
  const { result } = await changeLabelWorkflow(req.scope).run({
    input: { parcelId, label: req.validatedBody.label },
  });

  res.json({ ...(await readBoard(req.scope)), ...result, parcel_id: parcelId });
}

/** Takes a Parcel apart again. */
export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<UnpackedResponse>,
): Promise<void> {
  const kept = await unpackParcel(req.scope, req.params["id"] ?? "");

  res.json({ ...(await readBoard(req.scope)), kept });
}

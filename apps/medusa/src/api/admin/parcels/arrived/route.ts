import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { arriveParcels } from "~/parcels/moves";
import { readBoard } from "~/parcels/read";
import type { ParcelIds } from "~/parcels/schema";
import type { ParcelsResponse } from "~/parcels/types";

/** The Shoppers have these Parcels. */
export async function POST(
  req: AuthenticatedMedusaRequest<ParcelIds>,
  res: MedusaResponse<ParcelsResponse>,
): Promise<void> {
  await arriveParcels(req.scope, req.validatedBody.ids);

  res.json(await readBoard(req.scope));
}

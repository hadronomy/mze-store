import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { CarriersResponse } from "~/parcels/types";
import { readUsed } from "~/parcels/used";

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<CarriersResponse>,
): Promise<void> {
  res.json({ used: await readUsed(req.scope) });
}

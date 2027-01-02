import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readMakers } from "~/carriers/labels";
import { readSender } from "~/checkout/shop";
import type { CarriersResponse } from "~/parcels/types";
import { readUsed } from "~/parcels/used";

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<CarriersResponse>,
): Promise<void> {
  const [used, makers, shop] = await Promise.all([
    readUsed(req.scope),
    readMakers(req.scope),
    readSender(req.scope),
  ]);

  res.json({ used, makers, sends_from: shop?.postal_code ?? "" });
}

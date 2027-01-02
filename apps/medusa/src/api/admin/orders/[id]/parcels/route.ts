import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { isForCarrier, readParcels, readToPack } from "~/parcels/read";
import type { OrderParcelsResponse } from "~/parcels/types";

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<OrderParcelsResponse>,
): Promise<void> {
  const orderId = req.params["id"] ?? "";
  const [isDelivery, [toPack = null], parcels] = await Promise.all([
    isForCarrier(req.scope, orderId),
    readToPack(req.scope, orderId),
    readParcels(req.scope, "all", orderId),
  ]);

  res.json({ is_delivery: isDelivery, to_pack: toPack, parcels });
}

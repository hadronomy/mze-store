import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { isForCarrier, readParcels } from "~/parcels/read";
import type { OrderParcelsResponse } from "~/parcels/types";

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<OrderParcelsResponse>,
): Promise<void> {
  const orderId = req.params["id"] ?? "";
  const [isDelivery, parcels] = await Promise.all([
    isForCarrier(req.scope, orderId),
    readParcels(req.scope, "of_order", [orderId]),
  ]);

  res.json({ is_delivery: isDelivery, parcels });
}

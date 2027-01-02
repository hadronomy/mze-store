import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { markOrderFulfillmentAsDeliveredWorkflow } from "@medusajs/medusa/core-flows";
import { readParcel } from "~/email/parcel";
import type { Parcel } from "~/email/parcel";
import type { Handover, HandoverResponse } from "./types";

const handoverOf = ({ id, orders: [order], lines, ...parcel }: Parcel): Handover => ({
  fulfillment_id: id,
  order_id: order.id,
  order_number: order.number,
  shopper: order.home[0] ?? order.firstName,
  items: lines.map(({ price: _price, variant = null, picture = null, ...line }) => ({
    ...line,
    variant,
    picture,
  })),
  is_whole_order: parcel.isComplete,
  is_cancelled: parcel.isCancelled,
  handed_over_at: parcel.handedOverAt?.toISOString() ?? null,
});

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HandoverResponse>,
): Promise<void> {
  res.json({ handover: handoverOf(await readParcel(req.scope, req.params["id"] ?? "")) });
}

/** Records that the Shopper has the parcel. A second time changes nothing. */
export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HandoverResponse>,
): Promise<void> {
  const fulfillmentId = req.params["id"] ?? "";
  const parcel = await readParcel(req.scope, fulfillmentId);
  if (!parcel.handedOverAt) {
    await markOrderFulfillmentAsDeliveredWorkflow(req.scope).run({
      input: { orderId: parcel.orders[0].id, fulfillmentId },
    });
  }

  res.json({ handover: handoverOf(await readParcel(req.scope, fulfillmentId)) });
}

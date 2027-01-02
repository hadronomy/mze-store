import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import {
  cancelOrderFulfillmentWorkflow,
  createOrderShipmentWorkflow,
  markOrderFulfillmentAsDeliveredWorkflow,
} from "@medusajs/medusa/core-flows";
import { readParts } from "./parts";

/**
 * Records that the Carrier took these Parcels. Each Shopper gets the email that says so.
 *
 * A Parcel that left already, or that somebody unpacked, is no mistake: two people can press the
 * button, and a press that stopped half way can come again.
 */
export async function takeParcels(
  container: MedusaContainer,
  ids: ReadonlyArray<string>,
  operatorId: string,
): Promise<void> {
  const parts = await readParts(container, ids);
  // One at a time, because two Parcels of one Order wait for the same lock.
  for (const { id, order, labels } of parts.filter((part) => !part.shipped_at)) {
    await createOrderShipmentWorkflow(container).run({
      input: {
        order_id: order.id,
        fulfillment_id: id,
        created_by: operatorId,
        items: [],
        // Medusa replaces the labels with the ones that come here.
        labels,
      },
    });
  }
}

/** Records that the Shoppers have these Parcels. A second time changes nothing. */
export async function arriveParcels(
  container: MedusaContainer,
  ids: ReadonlyArray<string>,
): Promise<void> {
  const parts = await readParts(container, ids);
  for (const { id, order } of parts.filter((part) => !part.delivered_at)) {
    await markOrderFulfillmentAsDeliveredWorkflow(container).run({
      input: { orderId: order.id, fulfillmentId: id },
    });
  }
}

/** Takes a Parcel apart. Each Order in it waits on the shelf again. */
export async function unpackParcel(container: MedusaContainer, id: string): Promise<void> {
  const parts = await readParts(container, [id]);
  if (parts.some((part) => part.shipped_at)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The Carrier has this Parcel already, so nobody can unpack it.",
    );
  }
  for (const part of parts) {
    await cancelOrderFulfillmentWorkflow(container).run({
      input: { order_id: part.order.id, fulfillment_id: part.id, no_notification: true },
    });
  }
}

import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { createOrderShipmentWorkflow } from "@medusajs/medusa/core-flows";
import { z } from "@medusajs/framework/zod";

const Waiting = z.array(
  z.object({
    id: z.string(),
    order: z.object({ id: z.string() }),
    labels: z.array(
      z.object({ tracking_number: z.string(), tracking_url: z.string(), label_url: z.string() }),
    ),
  }),
);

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
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "fulfillment",
    fields: ["id", "order.id", "labels.*"],
    filters: { id: [...ids], shipped_at: null, canceled_at: null },
  });
  // One at a time, because two Parcels of one Order wait for the same lock.
  for (const { id, order, labels } of Waiting.parse(data)) {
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

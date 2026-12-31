import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { FulfillmentWorkflowEvents, OrderWorkflowEvents } from "@medusajs/framework/utils";
import { sendOrderEmailWorkflow } from "~/workflows/send-order-email";

interface Data {
  /** The Order that was placed, or the parcel that was shipped. */
  readonly id: string;
  /** The parcel that was prepared. */
  readonly fulfillment_id?: string;
  /** An Operator can prepare or ship a parcel without a word to the Shopper. */
  readonly no_notification?: boolean;
}

export default async function tellShopper({
  event: { name, data },
  container,
}: SubscriberArgs<Data>): Promise<void> {
  if (data.no_notification) {
    return;
  }
  await sendOrderEmailWorkflow(container).run({
    input: {
      about:
        name === OrderWorkflowEvents.PLACED
          ? { type: "order", id: data.id }
          : { type: "fulfillment", id: data.fulfillment_id ?? data.id },
      again: false,
    },
  });
}

export const config: SubscriberConfig = {
  event: [
    OrderWorkflowEvents.PLACED,
    OrderWorkflowEvents.FULFILLMENT_CREATED,
    FulfillmentWorkflowEvents.SHIPMENT_CREATED,
  ],
};

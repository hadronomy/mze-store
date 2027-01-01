import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import {
  FulfillmentWorkflowEvents,
  OrderWorkflowEvents,
  PaymentEvents,
} from "@medusajs/framework/utils";
import { followOrdersWorkflow } from "~/workflows/follow-orders";

/** The event only says “now”. What happened is in the records of Medusa. */
export default async function tellOdoo({ container }: SubscriberArgs): Promise<void> {
  await followOrdersWorkflow(container).run({ input: {} });
}

export const config: SubscriberConfig = {
  event: [
    OrderWorkflowEvents.PLACED,
    OrderWorkflowEvents.CANCELED,
    PaymentEvents.CAPTURED,
    PaymentEvents.REFUNDED,
    FulfillmentWorkflowEvents.SHIPMENT_CREATED,
    FulfillmentWorkflowEvents.DELIVERY_CREATED,
  ],
};

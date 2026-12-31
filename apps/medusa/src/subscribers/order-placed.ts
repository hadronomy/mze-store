import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { OrderWorkflowEvents } from "@medusajs/framework/utils";
import { sendOrderConfirmationWorkflow } from "~/workflows/send-order-confirmation";

export default async function confirmOrder({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>): Promise<void> {
  await sendOrderConfirmationWorkflow(container).run({ input: { orderId: data.id, again: false } });
}

export const config: SubscriberConfig = { event: OrderWorkflowEvents.PLACED };

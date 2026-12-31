import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import { sendNotificationsStep } from "@medusajs/medusa/core-flows";
import { readConfirmation } from "~/email/confirmation";
import { writeConfirmation } from "~/email/order-confirmation";

export const ORDER_CONFIRMATION = "order-confirmation";

const writeConfirmationStep = createStep(
  "write-order-confirmation",
  async ({ orderId }: { readonly orderId: string }, { container }) => {
    const { to, confirmation } = await readConfirmation(container, orderId);

    return new StepResponse([
      {
        to,
        channel: "email",
        template: ORDER_CONFIRMATION,
        resource_id: orderId,
        resource_type: "order",
        // Medusa and Resend both refuse a second email with the same key.
        idempotency_key: `${ORDER_CONFIRMATION}:${orderId}`,
        ...writeConfirmation(confirmation),
      },
    ]);
  },
);

/** Tells a Shopper that the shop has their Order. A second run for the same Order sends nothing. */
export const sendOrderConfirmationWorkflow = createWorkflow(
  "send-order-confirmation",
  (input: WorkflowData<{ readonly orderId: string }>) => {
    // An email that fails must never undo a sale, so it runs beside the Order
    // and tries again on its own.
    sendNotificationsStep(writeConfirmationStep(input)).config({
      maxRetries: 5,
      retryInterval: 5,
    });
  },
);

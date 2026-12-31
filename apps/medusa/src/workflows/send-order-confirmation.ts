import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import { sendNotificationsStep } from "@medusajs/medusa/core-flows";
import { readConfirmation } from "~/email/confirmation";
import { writeConfirmation } from "~/email/order-confirmation";
import { confirmationsOf, ORDER_CONFIRMATION } from "~/email/sent";

interface Input {
  readonly orderId: string;
  /** An Operator asks for one more email. */
  readonly again: boolean;
}

const writeConfirmationStep = createStep(
  "write-order-confirmation",
  async ({ orderId, again }: Input, { container }) => {
    const earlier = again ? (await confirmationsOf(container, orderId)).length : 0;
    const { to, confirmation } = await readConfirmation(container, orderId);

    return new StepResponse([
      {
        to,
        channel: "email",
        template: ORDER_CONFIRMATION,
        resource_id: orderId,
        resource_type: "order",
        // Medusa and Resend both refuse a second email with the same key. The count
        // gives the next email its own, and two clicks at once still send one.
        idempotency_key: [ORDER_CONFIRMATION, orderId, ...(earlier > 0 ? [earlier + 1] : [])].join(
          ":",
        ),
        ...writeConfirmation(confirmation),
      },
    ]);
  },
);

/** Tells a Shopper that the shop has their Order. A second run sends nothing, unless it is `again`. */
export const sendOrderConfirmationWorkflow = createWorkflow(
  "send-order-confirmation",
  (input: WorkflowData<Input>) => {
    // An email that fails must never undo a sale, so it runs beside the Order
    // and tries again on its own.
    sendNotificationsStep(writeConfirmationStep(input)).config({
      maxRetries: 5,
      retryInterval: 5,
    });
  },
);

import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { createStep, createWorkflow, StepResponse, when } from "@medusajs/framework/workflows-sdk";
import { sendNotificationsStep } from "@medusajs/medusa/core-flows";
import { sentAbout, writeMail } from "~/email/mail";
import type { Subject } from "~/email/mail";

interface Input {
  readonly about: Subject;
  /** An Operator asks for one more email. */
  readonly again: boolean;
}

const writeMailStep = createStep(
  "write-order-email",
  async ({ about, again }: Input, { container }) => {
    const mail = await writeMail(container, about);
    if (!mail) {
      return new StepResponse([]);
    }
    const { kind, ...message } = mail;
    const earlier = again ? (await sentAbout(container, [about.id])).length : 0;

    return new StepResponse([
      {
        channel: "email",
        template: kind,
        resource_id: about.id,
        resource_type: about.type,
        // Medusa and Resend both refuse a second email with the same key. The count
        // gives the next email its own, and two clicks at once still send one.
        idempotency_key: [kind, about.id, ...(earlier > 0 ? [earlier + 1] : [])].join(":"),
        ...message,
      },
    ]);
  },
);

/**
 * Sends a Shopper the news about their Order, when there is some.
 *
 * A second run sends nothing, unless it is `again`.
 */
export const sendOrderEmailWorkflow = createWorkflow(
  "send-order-email",
  (input: WorkflowData<Input>) => {
    const mail = writeMailStep(input);
    when(mail, ({ length }) => length > 0).then(() => {
      // An email that fails must never undo a sale, so it runs beside the Order
      // and tries again on its own.
      sendNotificationsStep(mail).config({ maxRetries: 5, retryInterval: 5 });
    });
  },
);

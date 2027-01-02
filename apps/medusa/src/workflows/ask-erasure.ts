import { MedusaError } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { sendNotificationsStep } from "@medusajs/medusa/core-flows";
import { aboutErasure } from "~/email/mail";
import { writeErasureAsked } from "~/email/erasure";
import { findPerson } from "~/erasure/find";
import { openOrdersIn } from "~/erasure/open-orders";
import { dueAfter, hashOf, makeSecret, openRequestOf, pageOf } from "~/erasure/requests";
import { traceOf } from "~/erasure/trace";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";

interface AskErasure {
  readonly customerId: string;
  /** Only when an Operator asks for the person. */
  readonly operator?: {
    readonly id: string;
    /** Who the Operator thinks it is, so that the wrong page erases nobody. */
    readonly email: string;
  };
}

const askStep = createStep(
  "ask-erasure",
  async ({ customerId, operator }: AskErasure, { container }) => {
    const trace = await traceOf(container, customerId);
    if (await openRequestOf(container, trace.customers)) {
      throw new MedusaError(
        MedusaError.Types.DUPLICATE_ERROR,
        "Somebody asked for this already. It is in the list of Erasures.",
      );
    }
    const person = await findPerson(container, trace);
    if (person.every(({ found }) => found.length === 0)) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "The shop forgot this person already.");
    }
    if (operator && !trace.emails.includes(operator.email)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `${operator.email} is another person. Find the right Customer first.`,
      );
    }
    const secret = makeSecret();
    const askedAt = new Date();
    const request = await container
      .resolve<ErasureModuleService>(ERASURE_MODULE)
      .createErasureRequests({
        customer_id: customerId,
        operator_id: operator?.id ?? null,
        asked_at: askedAt,
        due_at: dueAfter(askedAt),
        stop_hash: hashOf(secret),
      });
    const waitsFor = await openOrdersIn(container, trace.orders);

    return new StepResponse(
      trace.emails.map((to) =>
        aboutErasure("erasure-asked", request.id, {
          to,
          ...writeErasureAsked({
            due: request.due_at,
            waitsFor,
            hasOrders: trace.orders.length > 0,
            page: pageOf(secret),
          }),
        }),
      ),
      request.id,
    );
  },
  // Without the letter nobody could stop it, so a letter that does not leave takes the request back.
  async (id, { container }) => {
    if (id) {
      await container.resolve<ErasureModuleService>(ERASURE_MODULE).deleteErasureRequests(id);
    }
  },
);

/** Starts the three days of an Erasure Request, and tells the person. */
export const askErasureWorkflow = createWorkflow(
  "ask-erasure",
  (input: WorkflowData<AskErasure>) => {
    const letters = askStep(input);

    return new WorkflowResponse(sendNotificationsStep(letters));
  },
);

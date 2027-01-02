import { MedusaError } from "@medusajs/framework/utils";
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { sendNotificationsStep } from "@medusajs/medusa/core-flows";
import { writeErasureStopped } from "~/email/erasure";
import { aboutErasure } from "~/email/mail";
import { takeRequest } from "~/erasure/requests";
import { traceOf } from "~/erasure/trace";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";

const stopStep = createStep("stop-erasure", async (id: string, { container }) => {
  if (!(await takeRequest(container, id, { state: "stopped", ended_at: new Date() }))) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "It is too late to stop this Erasure, or somebody stopped it already.",
    );
  }
  const { customer_id: customerId } = await container
    .resolve<ErasureModuleService>(ERASURE_MODULE)
    .retrieveErasureRequest(id);
  const { emails } = await traceOf(container, customerId);

  return new StepResponse(
    emails.map((to) => aboutErasure("erasure-stopped", id, { to, ...writeErasureStopped() })),
  );
});

/** Keeps the person. It has no way back, because a letter that fails is no reason to forget them. */
export const stopErasureWorkflow = createWorkflow("stop-erasure", (id: WorkflowData<string>) => {
  sendNotificationsStep(stopStep(id)).config({ maxRetries: 5, retryInterval: 5 });
});

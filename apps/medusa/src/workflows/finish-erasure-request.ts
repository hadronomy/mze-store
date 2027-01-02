import { MedusaError } from "@medusajs/framework/utils";
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { takeRequest } from "~/erasure/requests";
import { Trace, traceOf } from "~/erasure/trace";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";
import { erasePersonWorkflow } from "./erase-person";

/** Writes down where the person is, because the Customer that leads there is the first to go. */
const startStep = createStep("start-erasure", async (id: string, { container }) => {
  const erasure = container.resolve<ErasureModuleService>(ERASURE_MODULE);
  const request = await erasure.retrieveErasureRequest(id);
  if (request.state === "working" && request.trace) {
    return new StepResponse({ key: id, trace: Trace.parse(request.trace) });
  }
  const trace = await traceOf(container, request.customer_id);
  if (request.state !== "working" && !(await takeRequest(container, id, { state: "working" }))) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Somebody stopped this request.");
  }
  await erasure.updateErasureRequests({ id, trace });

  return new StepResponse({ key: id, trace });
});

const endStep = createStep("end-erasure", async (id: string, { container }) => {
  await container
    .resolve<ErasureModuleService>(ERASURE_MODULE)
    .updateErasureRequests({ id, state: "done", trace: null, ended_at: new Date() });

  return new StepResponse(undefined);
});

/** Does what somebody asked. A try that stops leaves the request at work, for the next hour. */
export const finishErasureRequestWorkflow = createWorkflow(
  "finish-erasure-request",
  (id: WorkflowData<string>) => {
    erasePersonWorkflow.runAsStep({ input: startStep(id) });
    endStep(id);
  },
);

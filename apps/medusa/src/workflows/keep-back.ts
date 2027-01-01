import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import { noteStock } from "~/stock/reading";

const keepBackStep = createStep("keep-back", async (pieces: number, { container }) => {
  await noteStock(container, { keep_back: pieces });

  return new StepResponse(undefined);
});

/** Decides how many pieces of each Variant stay for the till. */
export const keepBackWorkflow = createWorkflow("keep-back", (pieces: WorkflowData<number>) => {
  keepBackStep(pieces);
});

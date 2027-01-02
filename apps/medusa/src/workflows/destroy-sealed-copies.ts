import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";

const destroyStep = createStep(
  "destroy-sealed-copies",
  async (ids: Array<string>, { container }) => {
    await container.resolve<ErasureModuleService>(ERASURE_MODULE).deleteSealedCopies(ids);

    return new StepResponse(undefined);
  },
);

/** Nobody can claim any more, so nobody needs these copies. */
export const destroySealedCopiesWorkflow = createWorkflow(
  "destroy-sealed-copies",
  (ids: WorkflowData<Array<string>>) => {
    destroyStep(ids);
  },
);

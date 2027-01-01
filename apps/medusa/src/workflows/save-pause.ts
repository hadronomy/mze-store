import { Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { readPause } from "~/checkout/pause";
import type { Pause } from "~/checkout/settings";

export const savePauseStep = createStep(
  "save-pause",
  async (change: { readonly is: Pause | null } | undefined, { container }) => {
    if (!change) {
      return new StepResponse(undefined);
    }
    const { storeId, metadata = null } = await readPause(container);
    // Medusa replaces all of the metadata, so the rest of it comes along.
    await container
      .resolve(Modules.STORE)
      .updateStores(storeId, { metadata: { ...metadata, pause: change.is } });

    return new StepResponse(undefined, { storeId, metadata });
  },
  async (done, { container }) => {
    if (done) {
      await container
        .resolve(Modules.STORE)
        .updateStores(done.storeId, { metadata: done.metadata });
    }
  },
);

/** Pauses the new Orders, or starts them again, and leaves the other settings alone. */
export const savePauseWorkflow = createWorkflow(
  "save-pause",
  (input: WorkflowData<{ readonly pause: Pause | null }>) =>
    new WorkflowResponse(savePauseStep(transform(input, ({ pause }) => ({ is: pause })))),
);

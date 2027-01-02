import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { CARRIERS_MODULE } from "~/modules/carriers";
import type { CarriersModuleService } from "~/modules/carriers";

const forgetAccountStep = createStep(
  "forget-carrier-account",
  async (id: string, { container }) => {
    // Not a soft delete: a password that nobody uses has no reason to stay in the database.
    await container.resolve<CarriersModuleService>(CARRIERS_MODULE).deleteCarrierAccounts(id);

    return new StepResponse(undefined);
  },
);

/** The shop stops using an account. The Parcels that left with it stay as they are. */
export const forgetCarrierAccountWorkflow = createWorkflow(
  "forget-carrier-account",
  (id: WorkflowData<string>) => {
    forgetAccountStep(id);
  },
);

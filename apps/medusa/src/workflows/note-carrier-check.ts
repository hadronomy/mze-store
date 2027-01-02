import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { CARRIERS_MODULE } from "~/modules/carriers";
import type { CarriersModuleService } from "~/modules/carriers";
import type { StoredAccount } from "~/modules/carriers/service";

/** What a later check found. Without `refusal`, the Carrier still accepts the account. */
interface Found {
  readonly account: Pick<StoredAccount, "id" | "sealed" | "refused_at">;
  readonly refusal: string | null;
}

const noteStep = createStep(
  "note-carrier-check",
  async ({ account: { id, sealed, refused_at: since }, refusal }: Found, { container }) => {
    const now = new Date();
    await container.resolve<CarriersModuleService>(CARRIERS_MODULE).updateCarrierAccounts({
      // An Operator can save another account while the Carrier still thinks about the old one.
      selector: { id, sealed },
      data:
        refusal === null
          ? { accepted_at: now, refused_at: null, refusal: null }
          : { refused_at: since ?? now, refusal },
    });

    return new StepResponse(undefined);
  },
);

/** Writes down what a Carrier said in the daily check. */
export const noteCarrierCheckWorkflow = createWorkflow(
  "note-carrier-check",
  (input: WorkflowData<Found>) => {
    noteStep(input);
  },
);

import { MedusaError } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { accountOf } from "~/account/customer";
import { helpAccount } from "~/account/service";
import type { Help } from "~/account/service";

interface HelpCustomer {
  readonly customerId: string;
  readonly help: Help;
}

/** A closed device cannot open again, so this step has no way back. It is the only one. */
const helpStep = createStep(
  "help-account",
  async ({ customerId, help }: HelpCustomer, { container }) => {
    const accountId = await accountOf(container, customerId);
    if (accountId === undefined) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "This Customer has no Account.");
    }

    return new StepResponse(await helpAccount(accountId, help));
  },
);

/** Does what an Operator asked for the Account of a Customer. */
export const helpAccountWorkflow = createWorkflow(
  "help-account",
  (input: WorkflowData<HelpCustomer>) => new WorkflowResponse(helpStep(input)),
);

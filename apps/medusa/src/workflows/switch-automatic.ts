import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { switchOff, switchOn } from "~/odoo/contact";

interface SwitchAutomaticInput {
  readonly isOn: boolean;
  readonly operatorId: string;
}

const switchAutomaticStep = createStep(
  "switch-automatic",
  async ({ isOn, operatorId }: SwitchAutomaticInput, { container }) => {
    await (isOn ? switchOn(container) : switchOff(container, { operatorId, undid: null }));

    return new StepResponse(undefined);
  },
);

/** Decides if the shop follows Odoo with no Operator. */
export const switchAutomaticWorkflow = createWorkflow(
  "switch-automatic",
  (input: WorkflowData<SwitchAutomaticInput>) => new WorkflowResponse(switchAutomaticStep(input)),
);

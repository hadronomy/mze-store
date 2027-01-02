import { MedusaError } from "@medusajs/framework/utils";
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { hasService } from "~/carriers/rules";
import type { ChosenService } from "~/carriers/types";
import { readDeliveryZones } from "~/checkout/zones";
import { CARRIERS_MODULE } from "~/modules/carriers";
import type { CarriersModuleService } from "~/modules/carriers";

interface ChooseCarrier {
  readonly zone: string;
  /** Nothing when the shop proposes nobody for this place. */
  readonly choice: ChosenService | null;
}

const checkChoiceStep = createStep(
  "check-carrier-choice",
  async ({ zone, choice }: ChooseCarrier, { container }) => {
    if (!(await readDeliveryZones(container)).some(({ id }) => id === zone)) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "The shop does not deliver to this place any more. Load the page again.",
      );
    }
    if (choice && !(await hasService(container, choice))) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The shop does not have this service now. Turn it on in the account of the Carrier first.",
      );
    }

    return new StepResponse(undefined);
  },
);

const write = async (carriers: CarriersModuleService, { zone, choice }: ChooseCarrier) => {
  await carriers.deleteCarrierRules(zone);
  if (choice) {
    await carriers.createCarrierRules({ id: zone, ...choice });
  }
};

const storeChoiceStep = createStep(
  "store-carrier-choice",
  async (input: ChooseCarrier, { container }) => {
    const carriers = container.resolve<CarriersModuleService>(CARRIERS_MODULE);
    const [before] = await carriers.listCarrierRules({ id: input.zone }, { take: 1 });
    await write(carriers, input);

    return new StepResponse(undefined, {
      zone: input.zone,
      choice: before ? { carrier: before.carrier, service: before.service } : null,
    });
  },
  async (before, { container }) => {
    if (before) {
      await write(container.resolve<CarriersModuleService>(CARRIERS_MODULE), before);
    }
  },
);

/** Chooses who brings the Parcels of one delivery zone. It changes no Parcel that exists. */
export const chooseCarrierWorkflow = createWorkflow(
  "choose-carrier",
  (input: WorkflowData<ChooseCarrier>) => {
    checkChoiceStep(input);
    storeChoiceStep(input);
  },
);

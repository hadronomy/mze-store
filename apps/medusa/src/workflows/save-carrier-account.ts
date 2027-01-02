import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { ask } from "~/carriers/ask";
import { open } from "~/carriers/vault";
import { CARRIERS_MODULE } from "~/modules/carriers";
import type { CarriersModuleService } from "~/modules/carriers";
import type { StoredAccount } from "~/modules/carriers/service";

/** Medusa writes the input of a workflow to the database, so the account comes closed. */
interface SaveAccount {
  readonly id: string;
  readonly sealed: string;
  readonly hasNewSecret: boolean;
  readonly services: ReadonlyArray<string>;
}

export const askCarrierStep = createStep(
  "ask-carrier",
  async ({ id, sealed }: Pick<SaveAccount, "id" | "sealed">) =>
    new StepResponse(await ask(id, await open(sealed))),
);

const storeAccountStep = createStep(
  "store-carrier-account",
  async ({ id, sealed, hasNewSecret, services }: SaveAccount, { container }) => {
    const carriers = container.resolve<CarriersModuleService>(CARRIERS_MODULE);
    const [before] = await carriers.listCarrierAccounts({ id }, { take: 1 });
    const now = new Date();
    const account: StoredAccount = {
      id,
      sealed,
      services: [...services],
      typed_at: before && !hasNewSecret ? before.typed_at : now,
      accepted_at: now,
      refused_at: null,
      refusal: null,
    };
    await (before
      ? carriers.updateCarrierAccounts(account)
      : carriers.createCarrierAccounts(account));

    return new StepResponse(undefined, { id, before });
  },
  async (done, { container }) => {
    if (!done) {
      return;
    }
    const carriers = container.resolve<CarriersModuleService>(CARRIERS_MODULE);
    await (done.before
      ? carriers.updateCarrierAccounts(done.before)
      : carriers.deleteCarrierAccounts(done.id));
  },
);

/** Asks the Carrier first, and saves only an account that it accepts. */
export const saveCarrierAccountWorkflow = createWorkflow(
  "save-carrier-account",
  (input: WorkflowData<SaveAccount>) => {
    const answer = askCarrierStep(transform(input, ({ id, sealed }) => ({ id, sealed })));
    when("the-carrier-accepts", answer, ({ _tag }) => _tag === "Accepted").then(() => {
      storeAccountStep(input);
    });

    return new WorkflowResponse(answer);
  },
);

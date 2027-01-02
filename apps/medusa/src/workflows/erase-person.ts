import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { ENV } from "~/environment";
import { findPerson } from "~/erasure/find";
import { PLACES, Receipt } from "~/erasure/places";
import { orders } from "~/erasure/places/orders";
import { seal } from "~/erasure/seal";
import type { Trace } from "~/erasure/trace";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";

interface ErasePerson {
  /** What the Sealed Copy is about: an Erasure Request, or an Order that got old. */
  readonly key: string;
  readonly trace: Trace;
}

/** Somebody can claim about an Order for this long (article 1964 of the Civil Code). */
const CLAIM_YEARS = 5;

/** The day that nobody can claim about these Orders any more. */
const lastClaim = (boughtAt: ReadonlyArray<Date>) => {
  const day = new Date(Math.max(...boughtAt.map((bought) => bought.getTime())));
  day.setUTCFullYear(day.getUTCFullYear() + CLAIM_YEARS);

  return day;
};

/** One copy for each key. The first try saw everything, and a later one finds only what is left. */
async function keepCopy(container: MedusaContainer, { key, trace }: ErasePerson, content: string) {
  const erasure = container.resolve<ErasureModuleService>(ERASURE_MODULE);
  const bought = (await orders.find(container, trace)).map((order) => order.bought);
  const [sealed] = await erasure.listSealedCopies({ key }, { select: ["id"] });
  // Without an Order there is nothing to claim, so nothing stays.
  if (bought.length === 0 || sealed) {
    return;
  }
  await erasure.createSealedCopies({
    key,
    customer_ids: trace.customers,
    content: await seal(content, ENV.SEALED_COPY_RECIPIENT),
    destroy_at: lastClaim(bought),
  });
}

/** Closes what the law wants to keep, before anything goes. */
const sealStep = createStep("seal-person", async (input: ErasePerson, { container }) => {
  const erasure = container.resolve<ErasureModuleService>(ERASURE_MODULE);
  const [request] = await erasure.listErasureRequests({ id: input.key });
  if (request?.receipt) {
    return new StepResponse(undefined);
  }
  const person = await findPerson(container, input.trace);
  await keepCopy(container, input, JSON.stringify(person, null, 2));
  if (request) {
    await erasure.updateErasureRequests({
      id: request.id,
      receipt: Receipt.parse(
        Object.fromEntries(person.map(({ place, found }) => [place, found.length])),
      ),
    });
  }

  return new StepResponse(undefined);
});

/*
 * These steps have no way back, because that is the point of an Erasure. Each can
 * run again, so the next try goes on where this one stopped.
 */

const emptySteps = PLACES.map((place) =>
  createStep(`empty-${place.name}`, async ({ trace }: ErasePerson, { container }) => {
    await place.empty(container, trace);

    return new StepResponse(undefined);
  }),
);

/** The shop must be able to show that the person is gone, so it looks once more. */
const checkStep = createStep(
  "check-person-is-gone",
  async ({ trace }: ErasePerson, { container }) => {
    const left = (await findPerson(container, trace)).flatMap(({ place, found }) =>
      found.length > 0 ? [place] : [],
    );
    if (left.length > 0) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `The person is still in: ${left.join(", ")}.`,
      );
    }

    return new StepResponse(undefined);
  },
);

/** Forgets a person in every place, and keeps one closed copy for a judge. */
export const erasePersonWorkflow = createWorkflow(
  "erase-person",
  (input: WorkflowData<ErasePerson>) => {
    sealStep(input);
    for (const emptyStep of emptySteps) {
      emptyStep(input);
    }
    checkStep(input);
  },
);

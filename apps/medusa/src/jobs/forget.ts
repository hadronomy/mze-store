import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { dueRequests, leftCarts, oldCopies, oldOrders } from "~/erasure/due";
import { traceOfOrder } from "~/erasure/trace";
import { destroySealedCopiesWorkflow } from "~/workflows/destroy-sealed-copies";
import { erasePersonWorkflow } from "~/workflows/erase-person";
import { messageOf } from "~/workflows/error-message";
import { finishErasureRequestWorkflow } from "~/workflows/finish-erasure-request";

/** Forgets who asked for it, and whoever the shop does not need any more. */
export default async function forget(container: MedusaContainer): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  /** One thing that fails does not stop the others, and the next hour tries it again. */
  const attempt = async (what: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      logger.error(`Could not forget ${what}. ${messageOf(error)}`);
    }
  };

  await attempt("the people who asked", async () => {
    for (const id of await dueRequests(container)) {
      await attempt(`the person of ${id}`, async () => {
        await finishErasureRequestWorkflow(container).run({ input: id });
      });
    }
  });
  await attempt("the buyers of old Orders", async () => {
    for (const id of await oldOrders(container)) {
      await attempt(`the buyer of ${id}`, async () => {
        const trace = await traceOfOrder(container, id);
        await erasePersonWorkflow(container).run({ input: { key: id, trace } });
      });
    }
  });
  await attempt("the Carts that somebody left", async () => {
    const trace = await leftCarts(container);
    if (trace) {
      await erasePersonWorkflow(container).run({ input: { key: "left-carts", trace } });
    }
  });
  await attempt("the Sealed Copies that are over", async () => {
    const ids = await oldCopies(container);
    if (ids.length > 0) {
      await destroySealedCopiesWorkflow(container).run({ input: [...ids] });
    }
  });
}

export const config = { name: "forget", schedule: "22 * * * *" };

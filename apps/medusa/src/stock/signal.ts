import { setTimeout as sleep } from "node:timers/promises";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { bringStockWorkflow } from "~/workflows/bring-stock";
import { messageOf } from "~/workflows/error-message";
import { noteStock } from "./reading";

/** A busy till sends a signal each second. Two Stock Readings a second are live enough. */
const REST_MS = 500;

let rest: Promise<unknown> = Promise.resolve();
let next: Promise<void> | undefined;

/**
 * Brings the stock as soon as it can, and ends when that is done.
 *
 * One Stock Reading runs and at most one waits. Everybody who asks while one
 * waits gets that one: it starts after they asked, so it knows what they know.
 */
export const bringStockSoon = (container: MedusaContainer): Promise<void> => {
  next ??= rest.then(() => {
    next = undefined;
    const reading = bring(container);
    rest = reading.then(() => sleep(REST_MS, undefined, { ref: false }));

    return reading;
  });

  return next;
};

/** Odoo says that its stock changed. */
export async function hearStockSignal(container: MedusaContainer): Promise<void> {
  const isFirst = next === undefined;
  await bringStockSoon(container);
  if (isFirst) {
    await quietly(container, () => noteStock(container, { signalled_at: new Date() }));
  }
}

const bring = (container: MedusaContainer) =>
  quietly(container, () => bringStockWorkflow(container).run());

/** Nobody waits for the answer, and the minute job tries again, so a failure goes to the log. */
async function quietly<A>(container: MedusaContainer, job: () => Promise<A>): Promise<void> {
  try {
    await job();
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`The stock did not come from Odoo: ${messageOf(error)}`);
  }
}

import { StepResponse } from "@medusajs/framework/workflows-sdk";
import { z } from "@medusajs/framework/zod";
import { completeCartWorkflow } from "@medusajs/medusa/core-flows";
import { refuseUnready } from "~/checkout/readiness";
import {
  blockShelves,
  suspendReservation,
  openShelves,
  restoreReservation,
  shelvesFor,
} from "~/stock/reservation";
import type { SuspendedReservation } from "~/stock/reservation";

// A Cart becomes an Order. Medusa makes the Order's own reservation between
// these two hooks, and nobody else may come to the shelves until it did. When a
// later step fails, Medusa runs the second function of each hook, last one first.

type Hooks = typeof completeCartWorkflow.hooks;

const Completed = z.object({ completed_at: z.union([z.string(), z.date()]).nullish() });

completeCartWorkflow.hooks.validate(
  async ({ input, cart }, { container }) => {
    // The Shopper can change the address after the payment started. A refusal
    // here gives the money back.
    await refuseUnready(container, input.id);

    return new StepResponse(
      undefined,
      // The browser and Stripe both complete a Cart, and the second one finds an Order.
      Completed.parse(cart).completed_at
        ? undefined
        : await suspendReservation(container, input.id),
    );
  },
  async (suspended: SuspendedReservation | undefined, { container }) => {
    if (suspended) {
      await restoreReservation(container, suspended);
    }
  },
);

/**
 * Medusa has this hook and leaves it out of its types and its documentation.
 * The public `orderCreated` comes after the call to Stripe, and the shelves would
 * stay blocked for all that time. Without the hook, Medusa does not start.
 */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- See above.
const { beforePaymentAuthorization } = completeCartWorkflow.hooks as Hooks &
  Record<"beforePaymentAuthorization", Hooks["validate"]>;

beforePaymentAuthorization(
  async ({ input }, { container }) => {
    const itemIds = await shelvesFor(container, input.id);
    await openShelves(container, input.id, itemIds);

    return new StepResponse(undefined, { cartId: input.id, itemIds });
  },
  async (opened, { container }) => {
    if (opened) {
      await blockShelves(container, opened.cartId, opened.itemIds);
    }
  },
);

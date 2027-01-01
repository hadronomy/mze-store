import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import { releaseOldReservations, releaseReservation, reserveForPayment } from "~/stock/reservation";

// Each of these is one step that changes everything or nothing, so none has
// something to roll back.

const reserveForPaymentStep = createStep(
  "reserve-for-payment",
  async (cartId: string, { container }) => {
    await reserveForPayment(container, cartId);

    return new StepResponse(undefined);
  },
);

/** Keeps the pieces of a Cart while its Shopper pays. */
export const reserveForPaymentWorkflow = createWorkflow(
  "reserve-for-payment",
  (cartId: WorkflowData<string>) => {
    reserveForPaymentStep(cartId);
  },
);

const releaseReservationStep = createStep(
  "release-reservation",
  async (cartId: string, { container }) => {
    await releaseReservation(container, cartId);

    return new StepResponse(undefined);
  },
);

/** Cancels the payment of a Cart and gives its pieces back. */
export const releaseReservationWorkflow = createWorkflow(
  "release-reservation",
  (cartId: WorkflowData<string>) => {
    releaseReservationStep(cartId);
  },
);

const releaseOldReservationsStep = createStep(
  "release-old-reservations",
  async (_: void, { container }) => {
    await releaseOldReservations(container);

    return new StepResponse(undefined);
  },
);

/** Gives back what the shop kept for 15 minutes and nobody paid for. */
export const releaseOldReservationsWorkflow = createWorkflow("release-old-reservations", () => {
  releaseOldReservationsStep();
});

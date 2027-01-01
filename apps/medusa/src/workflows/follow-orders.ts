import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import { followOrders } from "~/orders/follow";

/** It has nothing to roll back: Odoo does each operation once, and the next run goes on where this one stopped. */
const followOrdersStep = createStep("follow-orders", async (_: void, { container }) => {
  await followOrders(container);

  return new StepResponse(undefined);
});

/** Brings to Odoo whatever happened to the Orders. */
export const followOrdersWorkflow = createWorkflow("follow-orders", () => {
  followOrdersStep();
});

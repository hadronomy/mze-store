import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import { deliverInvoices } from "~/invoice/deliver";
import { alertAboutOrders } from "~/odoo/alerts";
import { askAgain, followOrders } from "~/orders/follow";

interface Input {
  /** The Sync Record that an Operator does not want to wait for. */
  readonly again?: string;
}

/*
 * These steps have nothing to roll back. Odoo does each operation once, and the
 * next run goes on where this one stopped.
 */

const askAgainStep = createStep("ask-again", async ({ again }: Input, { container }) => {
  if (again !== undefined) {
    await askAgain(container, again);
  }

  return new StepResponse(undefined);
});

const followOrdersStep = createStep("follow-orders", async (_: void, { container }) => {
  await followOrders(container);

  return new StepResponse(undefined);
});

const deliverInvoicesStep = createStep("deliver-invoices", async (_: void, { container }) => {
  await deliverInvoices(container);

  return new StepResponse(undefined);
});

const alertStep = createStep("alert-about-orders", async (_: void, { container }) => {
  await alertAboutOrders(container);

  return new StepResponse(undefined);
});

/** Brings to Odoo whatever happened to the Orders, and the Invoices of Odoo to the Shoppers. */
export const followOrdersWorkflow = createWorkflow(
  "follow-orders",
  (input: WorkflowData<Input>) => {
    askAgainStep(input);
    followOrdersStep();
    deliverInvoicesStep();
    alertStep();
  },
);

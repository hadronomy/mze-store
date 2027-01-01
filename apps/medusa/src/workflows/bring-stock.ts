import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk";
import { bringStock } from "~/stock/reading";

/** It has nothing to roll back: the next Stock Reading writes the whole truth again. */
const bringStockStep = createStep("bring-stock", async (_: void, { container }) => {
  await bringStock(container);

  return new StepResponse(undefined);
});

/** Makes the Online Allocation equal to what Odoo says now. */
export const bringStockWorkflow = createWorkflow("bring-stock", () => {
  bringStockStep();
});

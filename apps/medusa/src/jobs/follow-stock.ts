import type { MedusaContainer } from "@medusajs/framework/types";
import { bringStockWorkflow } from "~/workflows/bring-stock";

/** A Stock Signal that got lost is not lost for longer than this. */
export default async function followStock(container: MedusaContainer): Promise<void> {
  await bringStockWorkflow(container).run();
}

export const config = { name: "follow-stock", schedule: "* * * * *" };

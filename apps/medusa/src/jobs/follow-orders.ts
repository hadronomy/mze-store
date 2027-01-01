import type { MedusaContainer } from "@medusajs/framework/types";
import { followOrdersWorkflow } from "~/workflows/follow-orders";

/** Finds the Order whose event got lost, and tries again what did not work. */
export default async function followOrders(container: MedusaContainer): Promise<void> {
  await followOrdersWorkflow(container).run({ input: {} });
}

export const config = { name: "follow-orders", schedule: "* * * * *" };

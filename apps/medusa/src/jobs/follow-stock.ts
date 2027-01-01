import type { MedusaContainer } from "@medusajs/framework/types";
import { bringStockWorkflow } from "~/workflows/bring-stock";
import { releaseOldReservationsWorkflow } from "~/workflows/reservations";

/** What nobody paid for comes back first. A Stock Signal that got lost is then not lost for longer than a minute. */
export default async function followStock(container: MedusaContainer): Promise<void> {
  await releaseOldReservationsWorkflow(container).run();
  await bringStockWorkflow(container).run();
}

export const config = { name: "follow-stock", schedule: "* * * * *" };

import type { MedusaContainer } from "@medusajs/framework/types";
import { arrangePage } from "~/layouts/arrange";

/** Puts the Parcels beside the Order, above the Customer. */
export default ({ container }: { container: MedusaContainer }): Promise<void> =>
  arrangePage(container, "order.details", { "widget:mze:order-parcels": { order: -1 } });

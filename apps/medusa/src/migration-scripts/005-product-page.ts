import type { MedusaContainer } from "@medusajs/framework/types";
import { arrangePage } from "~/layouts/arrange";

/** Puts our cards near the top of the Product page. */
export default ({ container }: { container: MedusaContainer }): Promise<void> =>
  arrangePage(container, "product.details", {
    "core:ProductGeneralSection": { order: -3 },
    "widget:mze:product-information": { order: -2 },
    "widget:mze:attribute-roles": { order: -1 },
    "widget:mze:catalog-product": { order: -1 },
  });

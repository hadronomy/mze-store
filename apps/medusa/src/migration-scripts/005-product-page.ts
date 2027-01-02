import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

const PRODUCT_PAGE = "product.details";

/**
 * The place of each card on the Product page. The id of a widget gets the prefix
 * `widget:`, and a card that is absent here has the order 0.
 */
const WIDGETS = {
  "core:ProductGeneralSection": { order: -3 },
  "widget:mze:product-information": { order: -2 },
  "widget:mze:attribute-roles": { order: -1 },
  "widget:mze:catalog-product": { order: -1 },
};

/**
 * Puts our cards near the top of the Product page. Medusa shows a widget below
 * its own JSON card, where nobody looks.
 *
 * It is only the layout that an Operator starts with: each one can set their own
 * on the page, and a shared layout that somebody saved stays.
 */
export default async function arrangeProductPage({ container }: { container: MedusaContainer }) {
  const settings = container.resolve(Modules.SETTINGS);
  const [saved] = await settings.listLayoutConfigurations(
    { zone: PRODUCT_PAGE, user_id: null },
    { take: 1 },
  );

  if (!saved) {
    await settings.setSystemDefaultLayoutConfiguration(PRODUCT_PAGE, { widgets: WIDGETS });
  }
}

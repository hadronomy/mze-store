import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";

/** Refuses a Variant of Odoo that Medusa would sell with no look at the stock. */
export async function refuseEndless(
  container: MedusaContainer,
  productIds: ReadonlyArray<string>,
): Promise<void> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "variant",
    fields: ["id", "title", "product.title", "manage_inventory", "allow_backorder"],
    filters: {
      product_id: [...new Set(productIds)],
      $or: [{ manage_inventory: false }, { allow_backorder: true }],
    },
  });
  if (data.length === 0) {
    return;
  }

  const fromOdoo = await container
    .resolve<CatalogModuleService>(CATALOG_MODULE)
    .listCatalogMappings({ medusa_id: data.map(({ id }) => id) }, { select: ["medusa_id"] });
  const endless = data.find(({ id }) => fromOdoo.some(({ medusa_id }) => medusa_id === id));
  if (endless) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `“${endless.product?.title} ${endless.title}” comes from Odoo, and the shop sells only what Odoo counts. Keep “Manage inventory” on and “Allow backorders” off.`,
    );
  }
}

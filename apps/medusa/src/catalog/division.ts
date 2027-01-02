import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { Lines, Roles } from "@mze-store/catalog";
import type { Division, OdooProductRoles } from "~/api/admin/catalog/types";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import type { OdooProduct } from "~/modules/catalog/service";

export const described = ({ key, facts, roles }: OdooProduct): OdooProductRoles => ({
  odoo_key: key,
  facts,
  roles,
});

/** How the Odoo Product behind this Product is divided, or `null` when there is nothing to divide. */
export async function readDivision(
  container: MedusaContainer,
  productId: string,
  channel: string,
): Promise<Division | null> {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const [mapping] = await catalog.listCatalogMappings({ kind: "product", medusa_id: productId });
  const all = mapping ? await catalog.listOdooProducts() : [];
  const product = all.find(({ key }) => key === mapping?.odoo_key);
  if (!product || product.facts.variants.length < 2) {
    return null;
  }

  const attributes = new Set(Roles.inUse(product.facts).map(({ id }) => id));
  const parts = await catalog.listCatalogMappings(
    { kind: "product", odoo_key: product.key },
    { select: ["medusa_id", "part"] },
  );
  const partOf = new Map(parts.map(({ medusa_id: id, part }) => [id, part]));
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: ["id", "title", "status", "sales_channels.id"],
    filters: { id: [...partOf.keys()] },
  });

  return {
    ...described(product),
    products: data
      .filter(({ sales_channels: channels }) => channels?.some((linked) => linked?.id === channel))
      .map(({ id, title, status }) => ({ id, title, status, part: partOf.get(id) ?? "" }))
      .toSorted(Lines.byTitle),
    sharing: all
      .filter(
        ({ key, facts }) =>
          key !== product.key && Roles.inUse(facts).some(({ id }) => attributes.has(id)),
      )
      .map(described),
  };
}

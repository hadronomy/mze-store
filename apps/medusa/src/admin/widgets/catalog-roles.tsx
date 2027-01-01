import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { AttributeRoles } from "../components/catalog/attribute-roles";
import { catalogProduct, useCatalogImports } from "../lib/catalog";

export const config = defineWidgetConfig({
  // `migration-scripts/005-product-page.ts` says where it stands, by this id.
  id: "mze:attribute-roles",
  zone: "product.details.after",
});

/** How the Variants of Odoo become Products and choices. Nothing for a Product with one Variant. */
function CatalogRolesWidget({ data: product }: DetailWidgetProps<AdminProduct>): ReactNode {
  const imports = useCatalogImports();
  const { data } = useQuery(catalogProduct(imports.version, product.id, product.updated_at));

  return data?.division ? (
    <AttributeRoles productId={product.id} division={data.division} imports={imports} />
  ) : null;
}

export default CatalogRolesWidget;

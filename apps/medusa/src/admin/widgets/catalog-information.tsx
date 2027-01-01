import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { InformationCard } from "../components/information/information-card";
import { catalogProduct, useCatalogImports } from "../lib/catalog";

export const config = defineWidgetConfig({
  // `migration-scripts/005-product-page.ts` says where it stands, by this id.
  id: "mze:product-information",
  zone: "product.details.after",
});

/** What the law and a Shopper ask about a Product, and Medusa does not. */
function CatalogInformationWidget({ data: product }: DetailWidgetProps<AdminProduct>): ReactNode {
  const imports = useCatalogImports();
  const { data } = useQuery(catalogProduct(imports.version, product.id, product.updated_at));

  return data ? <InformationCard product={product} information={data.information} /> : null;
}

export default CatalogInformationWidget;

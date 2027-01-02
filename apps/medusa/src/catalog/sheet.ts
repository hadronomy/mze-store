import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { Content, Hints, Lines } from "@mze-store/catalog";
import type { SheetProduct, SheetResponse } from "~/api/admin/catalog/types";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { described } from "./division";
import { describe, DESCRIBED_FIELDS, readKnown } from "./information";
import { findSettings } from "./shop";

/** The facts of every Product of the shop, with what its names suggest for the empty ones. */
export async function readSheet(container: MedusaContainer): Promise<SheetResponse> {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const [{ channel }, known, mappings, odooProducts] = await Promise.all([
    findSettings(container),
    readKnown(container),
    catalog.listCatalogMappings({ kind: "product" }, { select: ["medusa_id", "odoo_key"] }),
    catalog.listOdooProducts(),
  ]);
  const keyOf = new Map(mappings.map(({ medusa_id: id, odoo_key: key }) => [id, key]));
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: [
      "id",
      "thumbnail",
      "status",
      "sales_channels.id",
      "variants.options.value",
      ...DESCRIBED_FIELDS,
    ],
    filters: { id: [...keyOf.keys()] },
  });
  const brands = [...known.brands.values()];

  return {
    products: data
      .filter(({ sales_channels: channels }) => channels?.some((linked) => linked?.id === channel))
      .map((product): SheetProduct => {
        const { supplier_brand, kind, latin_name, content, odoo, own, news } = describe(
          product,
          known,
        );
        // An Operator often shortens the title, and the one of Odoo still has the facts.
        const hints = Hints.read(
          [...new Set([product.title, odoo?.title])].filter(Boolean).join(" · "),
          brands,
        );
        const contents = Content.inChoices(
          (product.variants ?? []).map(({ options }) => (options ?? []).map(({ value }) => value)),
        );

        return {
          id: product.id,
          title: product.title,
          thumbnail: product.thumbnail ?? null,
          status: product.status,
          odoo_key: keyOf.get(product.id) ?? "",
          supplier_brand,
          kind,
          latin_name,
          content,
          choice_contents: contents ?? [],
          odoo: odoo && { title: odoo.title, supplier_brand: odoo.supplier_brand },
          own,
          news,
          hints: {
            supplier_brand: hints.supplierBrand ?? null,
            kind: hints.kind ?? null,
            content: hints.content ?? null,
          },
        };
      })
      .toSorted(Lines.byTitle),
    odoo_products: odooProducts.filter(({ facts }) => facts.variants.length > 1).map(described),
  };
}

import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Information } from "@mze-store/catalog";
import type { ProductId } from "@mze-store/catalog";
import type { StoredInformation } from "~/modules/information/service";

/*
 * Medusa's side of what a Shopper reads about a Product. Medusa has the title and
 * the text itself, so an edit in its own form counts. Our record has the rest.
 */

/** What `readInformation` needs of a Product. */
export const INFORMATION_FIELDS = [
  "title",
  "description",
  "product_information.supplier_brand_id",
  "product_information.odoo_title",
  "product_information.odoo_text",
  "product_information.odoo_supplier_brand_id",
] as const;

/** A Product from Query. The type of a link that only reads does not say that it can be absent. */
const Stored = z.object({
  title: z.string(),
  description: z.string().nullish(),
  product_information: z
    .object({
      supplier_brand_id: z.string().nullable(),
      odoo_title: z.string().nullable(),
      odoo_text: z.string().nullable(),
      odoo_supplier_brand_id: z.string().nullable(),
    })
    .nullish(),
});

export type Brands = ReadonlyMap<string, Information.SupplierBrand>;

export async function readBrands(container: MedusaContainer): Promise<Brands> {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity: "supplier_brand", fields: ["id", "name"] });

  return new Map(
    data.map(({ id, name }) => [id, { id: Information.SupplierBrandId.make(id), name }]),
  );
}

/** Reads a Product that Query found with `INFORMATION_FIELDS`. */
export const readInformation = (
  product: z.input<typeof Stored>,
  brands: Brands,
): Information.Information => {
  const { title, description, product_information: stored } = Stored.parse(product);
  const brandOf = (id: string | null | undefined) => {
    const supplierBrand = brands.get(id ?? "");
    return supplierBrand === undefined ? null : { supplierBrand };
  };

  return {
    title,
    ...(description ? { text: description } : null),
    ...brandOf(stored?.supplier_brand_id),
    odoo: {
      ...(stored?.odoo_title ? { title: stored.odoo_title } : null),
      ...(stored?.odoo_text ? { text: stored.odoo_text } : null),
      ...brandOf(stored?.odoo_supplier_brand_id),
    },
  };
};

/** The part that Medusa has no field for. */
export const recordOf = (
  product: ProductId,
  { supplierBrand, odoo }: Information.Information,
): StoredInformation => ({
  product_id: product,
  supplier_brand_id: supplierBrand?.id ?? null,
  odoo_title: odoo.title ?? null,
  odoo_text: odoo.text ?? null,
  odoo_supplier_brand_id: odoo.supplierBrand?.id ?? null,
});

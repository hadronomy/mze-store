import { model } from "@medusajs/framework/utils";
import { Content } from "@mze-store/catalog";
import SupplierBrand from "~/modules/information/models/supplier-brand";

/**
 * What the shop knows about a Product and Medusa has no field for.
 *
 * `odoo_title` and the others are what Odoo said last. A value of the shop that
 * differs from them is the Operator's own, and an import leaves it alone.
 */
const ProductInformation = model.define("product_information", {
  id: model.id({ prefix: "pinfo" }).primaryKey(),
  product_id: model.text().unique(),
  supplier_brand: model.belongsTo(() => SupplierBrand, { mappedBy: "products" }).nullable(),
  kind: model.enum([...Content.Kind.literals]).nullable(),
  /** The botanical name, such as “Phyllanthus emblica”. */
  latin_name: model.text().nullable(),
  /** What is inside one pack. A Variant that says its own content has that one. */
  content_amount: model.float().nullable(),
  content_unit: model.enum([...Content.Unit.literals]).nullable(),
  /** What a search engine shows. Without one, `Snippet.automatic` decides. */
  snippet_title: model.text().nullable(),
  snippet_text: model.text().nullable(),
  /** It stands before the others in a list that nobody sorted. */
  is_first: model.boolean().default(false),
  odoo_title: model.text().nullable(),
  odoo_text: model.text().nullable(),
  odoo_supplier_brand_id: model.text().nullable(),
  /** Checksums, in the order that a Shopper sees. */
  odoo_images: model.array().nullable(),
  /** The checksums of each Variant by its ID. Medusa adds to an object, so a Variant without images has an empty list. */
  odoo_variant_images: model.json().nullable(),
  /** The Operator's own fields for which Odoo has a new value that nobody looked at. */
  odoo_news: model.array().nullable(),
});

export default ProductInformation;

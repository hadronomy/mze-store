import { model } from "@medusajs/framework/utils";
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
  odoo_title: model.text().nullable(),
  odoo_text: model.text().nullable(),
  odoo_supplier_brand_id: model.text().nullable(),
});

export default ProductInformation;

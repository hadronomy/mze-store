import { model } from "@medusajs/framework/utils";
import ProductInformation from "~/modules/information/models/product-information";

/**
 * One line of the list in Odoo. Its ID comes from the Integration Key there, and
 * its name too. The rest is for the law (EU 2023/988, article 19): who answers
 * for a Product, beside each one that is not food.
 */
const SupplierBrand = model.define("supplier_brand", {
  id: model.id({ prefix: "sbrand" }).primaryKey(),
  name: model.text().searchable(),
  maker: model.text().nullable(),
  maker_address: model.text().nullable(),
  /** An email address or a website. */
  maker_contact: model.text().nullable(),
  /** The responsible person inside the EU, when the maker is outside it. */
  responsible: model.text().nullable(),
  responsible_address: model.text().nullable(),
  responsible_contact: model.text().nullable(),
  products: model.hasMany(() => ProductInformation, { mappedBy: "supplier_brand" }),
});

export default SupplierBrand;

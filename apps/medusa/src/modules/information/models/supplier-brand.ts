import { model } from "@medusajs/framework/utils";
import ProductInformation from "~/modules/information/models/product-information";

/** One line of the list in Odoo. Its ID comes from the Integration Key there. */
const SupplierBrand = model.define("supplier_brand", {
  id: model.id({ prefix: "sbrand" }).primaryKey(),
  name: model.text().searchable(),
  products: model.hasMany(() => ProductInformation, { mappedBy: "supplier_brand" }),
});

export default SupplierBrand;

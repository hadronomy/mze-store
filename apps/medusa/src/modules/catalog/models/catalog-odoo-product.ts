import { model } from "@medusajs/framework/utils";

/** One Odoo Product that is for sale: what tells its Variants apart, and what an Operator decided about it. */
const CatalogOdooProduct = model.define("catalog_odoo_product", {
  id: model.id({ prefix: "codoo" }).primaryKey(),
  /** The Integration Key of the Product. */
  odoo_key: model.text().unique(),
  odoo_id: model.number(),
  /** `Roles.Facts`, from the latest import. */
  facts: model.json(),
  /**
   * The entries of `Roles.Roles`, in `chosen`. Medusa merges an object into the
   * stored one, so a role that an Operator takes back would stay. It replaces a list.
   */
  roles: model.json().default({ chosen: [] }),
});

export default CatalogOdooProduct;

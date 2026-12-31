import { model } from "@medusajs/framework/utils";

/**
 * One Odoo record and the one Medusa record that stands for it.
 *
 * The unique indexes are the point of this table: the database refuses a
 * second answer to "which Medusa record is this?".
 */
const CatalogMapping = model.define("catalog_mapping", {
  id: model.id({ prefix: "cmap" }).primaryKey(),
  kind: model.enum(["product", "variant"]),
  /** The Integration Key. It stays the same when Odoo moves to another database. */
  odoo_key: model.text().unique(),
  odoo_id: model.number(),
  medusa_id: model.text().unique(),
});

export default CatalogMapping;

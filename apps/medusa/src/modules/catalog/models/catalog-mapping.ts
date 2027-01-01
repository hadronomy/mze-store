import { model } from "@medusajs/framework/utils";

/**
 * One Odoo record and the one Medusa record that stands for it in one part of
 * its Product.
 *
 * The unique indexes are the point of this table: the database refuses a
 * second answer to "which Medusa record is this?".
 */
const CatalogMapping = model
  .define("catalog_mapping", {
    id: model.id({ prefix: "cmap" }).primaryKey(),
    kind: model.enum(["product", "variant"]),
    /** The Integration Key. It stays the same when Odoo moves to another database. */
    odoo_key: model.text(),
    /** The key of the part. Empty when no Attribute Role divides the Odoo Product. */
    part: model.text().default(""),
    odoo_id: model.number(),
    medusa_id: model.text().unique(),
  })
  .indexes([{ on: ["odoo_key", "part"], unique: true }]);

export default CatalogMapping;

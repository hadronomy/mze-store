import { model } from "@medusajs/framework/utils";

/** What Medusa knows about its Stock Readings, and what an Operator decided about them. There is one row. */
const OdooStock = model.define("odoo_stock", {
  id: model.id({ prefix: "osto" }).primaryKey(),
  /** The pieces of each Variant that stay for the till. */
  keep_back: model.number().default(1),
  /** The latest Stock Reading. */
  read_at: model.dateTime().nullable(),
  /** Why the latest try brought no Stock Reading. */
  reason: model.text().nullable(),
  /** The latest Stock Reading with a new number, and how many Variants had one. */
  changed_at: model.dateTime().nullable(),
  changed_count: model.number().default(0),
  /** The Variants that Odoo sells and does not count. */
  uncounted_count: model.number().default(0),
  /** The latest Stock Signal. */
  signalled_at: model.dateTime().nullable(),
});

export default OdooStock;

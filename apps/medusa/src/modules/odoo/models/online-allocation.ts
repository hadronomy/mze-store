import { model } from "@medusajs/framework/utils";

/**
 * How many pieces of one Variant the web may sell, from the latest Stock Reading.
 *
 * Medusa's own stock number cannot hold this. It is higher when the till sold a
 * piece that is already promised, and nobody could tell afterwards by how much.
 */
const OnlineAllocation = model.define("online_allocation", {
  id: model.id({ prefix: "oall" }).primaryKey(),
  inventory_item_id: model.text().unique(),
  /** All the pieces that no one claimed in Odoo. Below zero when Odoo owes some. */
  free: model.number(),
  quantity: model.number(),
});

export default OnlineAllocation;

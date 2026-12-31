import { model } from "@medusajs/framework/utils";

/**
 * A stretch of time in which every check of Odoo ended in the same way.
 *
 * A check that finds nothing new makes the stretch longer and adds no row. A
 * year of checks every five minutes is then a few hundred rows, and the last
 * one is the present.
 */
const OdooContact = model.define("odoo_contact", {
  id: model.id({ prefix: "ocon" }).primaryKey(),
  /** “off” is a stretch without checks, because an Operator wanted none. */
  state: model.enum(["answered", "silent", "stuck", "off"]),
  since: model.dateTime(),
  /** The latest check of the stretch. */
  seen_at: model.dateTime(),
  /** Absent while it lasts. */
  ended_at: model.dateTime().nullable(),
  /** What the latest check of a silent or stuck stretch said. */
  reason: model.text().nullable(),
  /** Who switched Automatic off. */
  operator_id: model.text().nullable(),
  /** The import whose Undo switched it off. */
  undid: model.text().nullable(),
});

export default OdooContact;

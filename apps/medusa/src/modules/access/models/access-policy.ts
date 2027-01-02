import { model } from "@medusajs/framework/utils";

/** One version of the Access Policy. It never changes: the next save makes the next one. */
const AccessPolicy = model.define("access_policy", {
  id: model.id({ prefix: "apol" }).primaryKey(),
  /** The one with the highest number is true now. Two saves at the same time cannot both win. */
  version: model.number().unique(),
  /** Operator Group to its Abilities. */
  groups: model.json(),
  operator_id: model.text(),
});

export default AccessPolicy;

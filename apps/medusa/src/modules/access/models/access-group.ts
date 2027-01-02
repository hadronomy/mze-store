import { model } from "@medusajs/framework/utils";

/** An Operator Group of Pocket ID, with the people in it. */
const AccessGroup = model.define("access_group", {
  id: model.id({ prefix: "agrp" }).primaryKey(),
  /** The Access Policy knows a group by its name. Pocket ID can send a new group before it ends the old one with the same name. */
  name: model.text(),
  /** The `externalId` of SCIM. */
  pocket_id: model.text().unique(),
  /** The IDs of `access_operator`. */
  members: model.array(),
});

export default AccessGroup;

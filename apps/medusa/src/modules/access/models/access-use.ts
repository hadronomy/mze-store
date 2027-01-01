import { model } from "@medusajs/framework/utils";

/** The last day on which somebody used an Ability. It shows which Abilities a group does not need. */
const AccessUse = model
  .define("access_use", {
    id: model.id({ prefix: "ause" }).primaryKey(),
    who_id: model.text(),
    ability: model.text(),
    used_at: model.dateTime(),
  })
  .indexes([{ on: ["who_id", "ability"], unique: true }]);

export default AccessUse;

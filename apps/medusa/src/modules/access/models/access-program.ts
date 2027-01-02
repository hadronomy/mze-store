import { model } from "@medusajs/framework/utils";

/** What the key of one Program can do. A key without a row can do nothing. */
const AccessProgram = model.define("access_program", {
  id: model.id({ prefix: "aprog" }).primaryKey(),
  api_key_id: model.text().unique(),
  abilities: model.array(),
  until: model.dateTime(),
  given_by: model.text(),
});

export default AccessProgram;

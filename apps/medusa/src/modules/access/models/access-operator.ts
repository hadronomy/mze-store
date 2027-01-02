import { model } from "@medusajs/framework/utils";

/** What Pocket ID said last about one Operator. */
const AccessOperator = model.define("access_operator", {
  id: model.id({ prefix: "aopr" }).primaryKey(),
  user_id: model.text().unique(),
  /** The same value is the subject of their sign-in and the `externalId` of SCIM. */
  pocket_id: model.text().unique(),
  /** The whole SCIM resource. Pocket ID compares it, and sends again what is different. */
  profile: model.json(),
  is_active: model.boolean(),
  seen_at: model.dateTime().nullable(),
});

export default AccessOperator;

import { model } from "@medusajs/framework/utils";

/** An Ability that one Operator has until a time. */
const AccessLoan = model.define("access_loan", {
  id: model.id({ prefix: "aloan" }).primaryKey(),
  user_id: model.text().index(),
  ability: model.text(),
  until: model.dateTime(),
  /** The Operator who gave it. */
  given_by: model.text(),
});

export default AccessLoan;

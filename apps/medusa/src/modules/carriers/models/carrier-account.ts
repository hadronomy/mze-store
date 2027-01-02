import { model } from "@medusajs/framework/utils";

/**
 * The account of the shop with one Carrier. The Carrier accepted it at least once, because
 * nothing saves one before.
 */
const CarrierAccount = model.define("carrier_account", {
  /** The Carrier, by its name in the code. One contract each. */
  id: model.text().primaryKey(),
  /** Every field of it in one text that only Medusa opens. See `~/carriers/vault`. */
  sealed: model.text(),
  /** The codes of the services that the contract has. */
  services: model.array(),
  /** The last time that somebody typed a secret. */
  typed_at: model.dateTime(),
  /** The last time that the Carrier accepted it. */
  accepted_at: model.dateTime(),
  /** Since when the Carrier refuses it, and what it says. */
  refused_at: model.dateTime().nullable(),
  refusal: model.text().nullable(),
});

export default CarrierAccount;

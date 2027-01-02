import { model } from "@medusajs/framework/utils";

/** The Carrier Service that the shop proposes for the Parcels to one delivery zone. */
const CarrierRule = model.define("carrier_rule", {
  /** The Service Zone of Medusa. It has one rule at most. */
  id: model.text().primaryKey(),
  carrier: model.text(),
  /** The code that the Carrier gives to the service. */
  service: model.text(),
});

export default CarrierRule;

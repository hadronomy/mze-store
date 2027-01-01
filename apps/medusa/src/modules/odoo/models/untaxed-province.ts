import { model } from "@medusajs/framework/utils";

/** A Province for which Odoo has no tax, from the latest Catalog Import. The web does not deliver there. */
const UntaxedProvince = model.define("untaxed_province", {
  id: model.id({ prefix: "uprov" }).primaryKey(),
  /** Lowercase ISO 3166-2. */
  province: model.text().unique(),
  reason: model.enum(["no rule", "another rule", "no delivery tax"]),
});

export default UntaxedProvince;

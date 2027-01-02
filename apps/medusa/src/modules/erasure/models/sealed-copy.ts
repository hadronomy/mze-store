import { model } from "@medusajs/framework/utils";

/**
 * What the shop must still have for a judge, and may not look at.
 *
 * It is an age file. Medusa has the key that closes it, and not the one that opens it.
 */
const SealedCopy = model.define("sealed_copy", {
  id: model.id({ prefix: "seal" }).primaryKey(),
  /** What it is about: an Erasure Request, or an Order that got old. One copy for each. */
  key: model.text().unique(),
  /** The Tombstones whose data is inside. An Order leads to its Customer, and so to this copy. */
  customer_ids: model.array(),
  content: model.text(),
  destroy_at: model.dateTime().index(),
});

export default SealedCopy;

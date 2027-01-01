import { model } from "@medusajs/framework/utils";

/**
 * One thing that happened to an Order, and how far Odoo got with it.
 *
 * An Order has one record for itself, and one for each Parcel that left, each
 * refund, and its cancellation. Nothing deletes them.
 */
const SyncRecord = model
  .define("sync_record", {
    id: model.id({ prefix: "sync" }).primaryKey(),
    kind: model.enum(["order", "parcel", "cancellation", "refund"]),
    /** The Medusa ID of the Order, the Parcel, or the refund. Odoo does each key once. */
    key: model.text(),
    order_id: model.text().index(),
    happened_at: model.dateTime(),
    /**
     * “refused” waits for a person, and “waiting” for the next try. “dropped” is
     * an Order that Odoo refused and that somebody cancelled then.
     */
    state: model.enum(["waiting", "accepted", "refused", "dropped"]).default("waiting"),
    /**
     * What Medusa sends, as long as it waits for an answer. It is written once, so
     * that each try says the same. It names the Shopper, so nobody keeps it after.
     */
    request: model.json().nullable(),
    tries: model.number().default(0),
    next_try_at: model.dateTime(),
    /** What the latest try said, when it did not work. */
    reason: model.text().nullable(),
    accepted_at: model.dateTime().nullable(),
    /** Only for an Order: since when the free stock of Odoo leaves its pieces out. */
    counted_at: model.dateTime().nullable(),
    sale_name: model.text().nullable(),
    /** The Invoice of an Order, or the credit note of a refund. */
    invoice_id: model.number().nullable(),
    invoice_number: model.text().nullable(),
    /** When the Invoice or the credit note went to the Shopper. Nobody keeps the document. */
    delivered_at: model.dateTime().nullable(),
  })
  .indexes([{ on: ["kind", "key"], unique: true }]);

export default SyncRecord;

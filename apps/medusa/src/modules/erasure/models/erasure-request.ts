import { model } from "@medusajs/framework/utils";

/**
 * Somebody asked the shop to forget a person, and how far that got.
 *
 * Nothing deletes a request. It is the proof that the shop did it, and when.
 */
const ErasureRequest = model
  .define("erasure_request", {
    id: model.id({ prefix: "erase" }).primaryKey(),
    /** The Customer stays as a Tombstone, so this names nobody after the end. */
    customer_id: model.text(),
    /** The Operator who asked for the person. Nobody when the person asked. */
    operator_id: model.text().nullable(),
    asked_at: model.dateTime(),
    /** Before this, the person can change their mind. */
    due_at: model.dateTime(),
    state: model.enum(["waiting", "working", "done", "stopped"]).default("waiting"),
    /** The hash of the secret in the letter. Who has it can stop the request. */
    stop_hash: model.text().unique(),
    /**
     * Where the person is. A try that stops halfway needs it, because the Customer
     * is empty by then. It names the person, so nobody keeps it after.
     */
    trace: model.json().nullable(),
    /** How many things each place had. */
    receipt: model.json().nullable(),
    ended_at: model.dateTime().nullable(),
  })
  // Two presses of one button make one request.
  .indexes([{ on: ["customer_id"], unique: true, where: "state in ('waiting', 'working')" }]);

export default ErasureRequest;

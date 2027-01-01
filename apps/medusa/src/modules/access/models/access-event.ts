import { model } from "@medusajs/framework/utils";

/** One thing that somebody did in the admin. */
const AccessEvent = model
  .define("access_event", {
    id: model.id({ prefix: "aevt" }).primaryKey(),
    at: model.dateTime(),
    who_id: model.text(),
    /** As it was then. A person who left still has a name here. */
    who_name: model.text(),
    who_kind: model.enum(["operator", "program", "pocket-id"]),
    /** Absent for an address that only the owners can use. */
    ability: model.text().nullable(),
    method: model.text(),
    path: model.text(),
    /** What changed, for a change of the access itself. */
    detail: model.json().nullable(),
  })
  .indexes([{ on: ["at"] }]);

export default AccessEvent;

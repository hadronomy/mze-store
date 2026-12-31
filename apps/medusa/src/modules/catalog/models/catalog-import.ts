import { model } from "@medusajs/framework/utils";
import type { Wanted } from "@mze-store/catalog";

/** One read of the whole Odoo catalog, and what it changed. */
const CatalogImport = model
  .define("catalog_import", {
    id: model.id({ prefix: "cimp" }).primaryKey(),
    state: model.enum(["running", "done", "failed"]).default("running"),
    /** The Operator. Absent when the shop follows Odoo with nobody's help. */
    started_by: model.text().nullable(),
    /** The last sign of life of the process that runs this import. */
    seen_at: model.dateTime(),
    finished_at: model.dateTime().nullable(),
    created: model.number().default(0),
    updated: model.number().default(0),
    unchanged: model.number().default(0),
    skipped: model.number().default(0),
    /** The Products that the import could not take, and why. */
    problems: model.json<Array<Wanted.Problem>>().default([]),
    /** Everything that the import set out to change, before its first write. `Listing.Change` reads it. */
    change: model.json().nullable(),
    /** Every Product in `change`, so that the history of one Product is quick to find. */
    product_ids: model.array().default([]),
    /** The import that this one takes back. */
    undoes: model.text().nullable(),
    /** Why the import stopped before the end. */
    error: model.text().nullable(),
  })
  .indexes([
    { name: "IDX_catalog_import_product_ids", on: ["product_ids"], type: "GIN" },
    {
      name: "IDX_catalog_import_running_unique",
      on: ["state"],
      unique: true,
      where: "state = 'running'",
    },
  ]);

export default CatalogImport;

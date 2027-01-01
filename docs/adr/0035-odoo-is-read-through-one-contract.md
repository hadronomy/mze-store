# Odoo is read through one contract

Odoo owns the Products, their prices, the stock and the fiscal records. Medusa
owns what a Shopper sees and buys. This decision is about the line between them.

## Decision

The Odoo addon `mze_medusa_bridge` gives three methods over JSON-2 that
only read, and each answer has a version. `read_catalog_batch` returns pages of
`mze.odoo.catalog.v3`, `read_image` returns one image of it as `mze.odoo.image.v1`,
and `read_stock` returns all of `mze.odoo.stock.v1` at once. Medusa never reads a core Odoo
model, so an Odoo update cannot change what Medusa receives without a change to
the contract.

`packages/odoo-bridge` is the other half: one Effect service, `OdooBridge`, that
decodes each answer with a schema and names each failure.

- **Identity.** The addon gives each Product and Variant a UUID, the Odoo
  Integration Key. A SKU, a barcode and a name all change, so none of them
  identifies a record.
- **Route.** `ODOO_BASE_URL` accepts the private Odoo route, the service inside
  the cluster, and a loopback address for a stand-in. The client refuses every
  other host before it sends the key.
- **Credential.** The key belongs to a Service User that can read the bridge and
  nothing else. It comes from OpenBao. An Operator's password or a database
  password is never used.

Medusa starts without a key in development, and an import then says that Odoo is
not connected. Every other environment needs the key.

## Consequences

- The addon and the client change together. `bun run odoo:contract` in
  `apps/medusa` proves that a deployed Odoo has them, before a rollout. See
  the [runbook](../runbooks/odoo-json2-gate.md).
- Orders and Invoices get their own methods. These three stay read-only.
- The package is ESM and CommonJS, and `effect` stays outside of both, so that
  Medusa and the package use the same Effect. See
  [ADR-0012](0012-the-medusa-backend-is-a-tsc-island.md).

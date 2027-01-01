# `@mze-store/odoo-bridge`

Talks to Odoo through the Bridge Contract: it reads the catalog and the stock, and
tells Odoo what happens to the web Orders. See
[ADR-0035](../../docs/adr/0035-odoo-is-read-through-one-contract.md).

```ts
import { OdooBridge } from "@mze-store/odoo-bridge";
import { Effect, Layer, Redacted } from "effect";
import { FetchHttpClient } from "effect/http";

const Odoo = OdooBridge.layer({
  apiKey: Redacted.make(ENV.ODOO_API_KEY),
  baseUrl: ENV.ODOO_BASE_URL,
  database: ENV.ODOO_DATABASE,
}).pipe(Layer.provide(FetchHttpClient.layer));

const firstPage = OdooBridge.readCatalogBatch({ limit: 100 }).pipe(Effect.provide(Odoo));
```

- `readCatalogBatch({ cursor?, limit? })` reads one page of 1 to 100 Products.
  Give it `nextCursor` to read the next one. `null` means that this was the last.
- `readStock(orderIds?)` reads how many pieces of every Variant are free, all at once. The
  numbers are absolute, so one read corrects everything that was missed before.
  `free` is `null` for a Variant that nobody in Odoo counts. `countedOrders` names
  those of the given Orders whose pieces the numbers already leave out.
- `send(operation)` tells Odoo about a paid Order, a Parcel that left, a
  cancellation, or a refund. See [Operations](#operations).
- `readInvoices(orderId)` reads all that the Invoice and the credit notes of an
  Order show.
- `checkContract` proves that Odoo has every method, that the ones that read are
  read-only, and that the catalog has at least one Product.

Each failure is a tagged error with a message that an Operator can read, so
`Effect.catchTag("AuthenticationFailed", …)` works. When Odoo itself refuses a
request, `OdooRequestRejected` keeps the reason that Odoo gave. A request stops
after 20 seconds. `requestTimeout` changes that.

A failure to read also has `isRetryable`: true when the same request can succeed
later with no help from a person, such as after a restart of Odoo.
`OdooBridge.patient` is the same service with that in mind. It reads a page up to
five more times, with longer and longer waits, about one minute in all. Use it
for work in the background, and not when a person waits for the answer.

```ts
const Background = OdooBridge.patient.pipe(Layer.provide(Odoo));
```

## Operations

```ts
const sale = OdooBridge.send({ kind: "order", request: order }).pipe(
  Effect.catchTag("OperationRefused", ({ reason }) => askAPerson(reason)),
);
```

`request.id` names what happened. Odoo saves it together with the sale, the
Invoice, or the credit note, so an operation that Medusa sends again returns the
first answer and makes nothing new.

There are two ways to fail. `OperationRefused` means that Odoo understood, saved
nothing, and that `reason` tells a person what to correct. After every other
failure nobody knows if Odoo did the work. Send the same operation again.

The `total` of a line is what the Shopper paid, with tax. Odoo keeps each cent.

## Catalog Batch

Each Catalog Batch identifies the public price list, its ISO currency, and the
time at which Odoo resolved prices. It returns no more than 100 Products. Each
Product contains:

- its immutable Odoo Integration Key, Odoo ID, Source Revision, name,
  description, archive state, and sale state;
- stable attribute, attribute-value, and template-value IDs;
- the ordered tax rules, grouped-tax identity, base behavior, and Product image
  reference;
- every Variant, including archived or unsaleable Variants;
- each Variant's immutable Odoo Integration Key, internal reference, barcode,
  stable attribute-value IDs, image reference, and resolved price-list price.

The resolved price follows Odoo's per-Variant price behavior. The contract does
not include the POS `review_needed` field. Use `active` and `saleOk` for catalog
publication decisions.

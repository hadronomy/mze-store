# `@mze-store/catalog`

Decides what an import of the Odoo catalog changes in the shop. It knows Odoo's
contract and not Medusa: a shop is a service that `apps/medusa` gives.

```ts
import { Import } from "@mze-store/catalog";

const preview = Import.plan(); // reads and decides, and writes nothing
const report = Import.run();
const approval = Import.run({ approved: [[variantId, price]] }); // accepts a Price Proposal
```

Both need an `OdooBridge`, a `Shop` and a `History`. The design, and why it is a
comparison and not a list of steps, is in
[ADR-0036](../../docs/adr/0036-an-import-compares-two-listings.md).

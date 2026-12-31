# An import compares two Listings

## The problem

An import that walks through Odoo and corrects Medusa record by record breaks
when names move. SKU `A` goes from one Product to another, and `B` comes back.
Each single write is right, but the database refuses the first one, because the
SKU is still taken. A stop halfway leaves a third state that no code expects.

We tried to repair this step by step, and each repair found the next case. The
steps were the wrong idea.

## Decision

A **Listing** is everything that the shop sells at one moment: all Products and
all Variants, as plain records. An import reads the Listing that is live, works
out the one that is wanted, and writes the difference.

```ts
export const Variant = Schema.Struct({
  id: Relation.Key(VariantId),
  sku: Relation.Unique(Sku),
  // …
});
export const Listing = Relation.make({ Product, Variant });

const { wanted, problems } = Wanted.from({ live, sold, ordered, imported });
yield * Listing.converge(live, wanted, shop.write);
```

`packages/catalog` has the parts:

| Module     | What it does                                                          |
| ---------- | --------------------------------------------------------------------- |
| `Relation` | records with keys and unique values: `diff`, `patch`, `converge`      |
| `Offer`    | reads one Odoo Product as the shop would sell it, or says what to fix |
| `Wanted`   | decides the whole Listing. A pure function                            |
| `Import`   | reads, decides, records, writes, reports                              |
| `Shop`     | what an import needs from a shop. Medusa implements it                |
| `History`  | what the shop remembers about its imports                             |

### Two writes, in any order of rows

`converge` writes at most twice. The first write removes records, and releases
each unique value that must move. What is left is a part of a valid Listing, so
it is valid. The second write claims only values that nobody holds. No order of
rows can fail in either write.

Only `converge` can make a `Step`, and the types refuse a wanted Listing in the
place of a live one.

### After a stop, import again

There is no compensation and no repair. The next import compares what is live
now, whatever that is, with what Odoo says.

### A Product is all new or all as it was

A Product that cannot be sold, or that wants a name which another Product has,
keeps its last good version. It goes into the report with the reason, and the
others go on.

### Who owns what

| Odoo                                 | The Operator                  |
| ------------------------------------ | ----------------------------- |
| SKU, barcode, price, options         | title, texts, images          |
| which Products and Variants are sold | status: when a Product is out |

- A new Product is a draft, and it takes every price from Odoo.
- A Published Product takes a small change at once. A new Variant, a price that
  changes by 30 % or more, and a price that goes to zero become a Price Proposal.
  The shop keeps what it had until an Operator approves. A typing error in Odoo
  therefore reaches a Shopper only when it is small.
- An approval is an import that names the Variant and the price that the Operator
  saw. When Odoo asks for another price by then, that one waits again.
- Medusa lists exactly the Variants that Odoo sells. One in an open Order stays
  until the Order ships.
- A Product that Odoo stops selling leaves the Sales Channel. It keeps its status
  and comes back complete.
- When more than 10 Published Products would leave in one import, each of them
  becomes an Exit Proposal and stays for sale. Somebody can archive the wrong
  category in Odoo, and that must not empty the shop. Everything else in the
  import goes on. An Operator approves them one by one or together, and one that
  Odoo sells again needs nobody.
- An import does not touch a Product that an Operator made by hand.

### What a Published Product has

A Product uses Medusa's own status, and the normal button publishes it. Medusa
refuses while something is missing, and says what. A Published Product is in
Odoo, has a description and an image, and has a Variant with a price.

The rule holds for as long as the Product is published. An Operator cannot empty
the description of one. An import can leave one without a price, when Odoo
replaces all its Variants at once. Then the new Variants wait for an Operator.

A Product that is only in Medusa cannot be published. Odoo makes the Invoice, and
it can do that only for a Product that it has.

### Prices have no tax

Odoo sends a price with or without tax, and says which. Medusa keeps it without
tax and adds the tax of the Shopper's Province. A price that keeps its tax would
be taxed twice.

### The history is a log of changes

Before the first write, an import saves the complete change in
`catalog_import`. The changes put together give the Listing of any day. Three
features read them:

- **The log** says what each import changed. `Lines.of(change)` turns a change
  into lines such as “price, 10.00, 12.00”.
- **A preview** decides with the code of the import, and writes nothing.
- **An Undo** turns the latest change around. It uses the same `converge`, so it
  can stop halfway like any import.

An Operator can undo only the latest import that changed something, and only
once. Nothing newer builds on that one. A Product that the import created stays as
a draft outside the shop, because an Operator can already have written its texts. A
Variant that the import removed comes back with a new ID, because Medusa does not
give an ID again. The next import reads Odoo and makes the same change once more,
so an Undo gives time to correct Odoo.

## Considered options

- **A saga with compensation for each Product.** Compensation needs a correct
  state to go back to, and it cannot run when the process is gone.
- **Effect's `EventLog`.** It is for clients that write at the same time and
  synchronize later. We have one writer, and one row for each import is enough.
- **Classes as models.** `Schema.Class` ties the data to one constructor. A
  record that goes through a diff, JSON and a database is easier as plain data.

## Consequences

- `test/relation.test.ts` checks the laws of `Relation` with random data, and
  `test/import.test.ts` checks the import with random histories that stop
  halfway. `integration-tests/catalog-law.spec.ts` does the same with Medusa and
  PostgreSQL.
- An import reads the complete shop. This is right for some thousand Products.
  300 Products take 22 seconds to create, and half a second when nothing changed.
- Medusa creates a new option when the name or the values of an attribute change.
  Refer to a Variant by its ID or SKU, and never by the ID of an option.

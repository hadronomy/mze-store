# Odoo decides the tax

## The problem

The web had one rate for each place: 7 % in Canarias and 21 % in the rest of Spain. Odoo
has a rate for each Product. A Product with 3 % in Odoo cost more on the web than at the
till, and Odoo refused the paid Order, because its tax was not the one that the Shopper
paid (ADR-0044).

## Decision

**Odoo decides the tax of each Product in each place, and the Catalog Import brings it.**

- **One function gives both answers.** The add-on finds the fiscal position for a place,
  and the tax of a Product under it, in one piece of code. The catalog uses it to say what a
  Shopper pays, and `accept_order` uses it to check what the Shopper paid.
- **A Product has a Tax Class**: its taxes in every Tax Region, such as “IGIC 3 % ·
  IVA 10 %”. It is a part of the Listing, so it is in the preview, the log and the Undo of an
  import like a price.
- **Medusa keeps a class as a Product Type.** Each class has one rule on one Tax Rate in
  each Tax Region. A class never changes: a Product moves to another one.
- **The default rate of a Tax Region is the tax of a delivery**, from the Product “Envío” in
  Odoo. The price that an Operator typed for the delivery stays the same with its tax.
- **A new rate applies at once**, also for a Published Product. Until then, Odoo would refuse
  each Order with it.
- **A Product with no tax, or with two, stays as it is.** It is a Problem of the import, and
  somebody corrects it in Odoo.
- **What somebody changes by hand in Medusa goes back** at the next check.

### A Province without a rule

Odoo has a position for “the rest of the world”, and falls back to it for each Province that
nobody gave a rule. In the standard chart of the Canary Islands that is the whole Peninsula,
and its tax is 0 %, as an export. Nobody decided that, so the add-on leaves out a Province
that only such a position covers.

Medusa calls it an Untaxed Province. So is one that Odoo treats in another way than the rest
of its Tax Region, and one where “Envío” has no tax. The web takes no Order for a delivery
there, because Odoo would refuse it after the payment.

## Considered options

- **A rule for each Product**, which Medusa also has. Medusa loads every rule of a rate for
  each price that it shows. To find the tax of 24 lines took 5 ms with classes, and 137 ms
  with rules for 3000 Products.
- **Our own tax provider with our own table.** It is as fast, and it puts code of ours in
  every price. The tax pages of Medusa would then show rates that nobody pays.
- **Only the rate of the Canaries from Odoo, and a table for the rest.** A 3 % in Canarias can
  be 4 %, 10 % or 21 % on the Peninsula. Only the accountant knows, and their place is Odoo.

## Consequences

- The Product Type is not free for anything else.
- The catalog contract is `mze.odoo.catalog.v2`. The add-on and Medusa must go live together.
- After the first import with this version, every Product has a change in the log.
- An Invoice to an address on the Peninsula for a delivery to Tenerife has IGIC. The place of
  the delivery decides, and no more the address of the buyer.

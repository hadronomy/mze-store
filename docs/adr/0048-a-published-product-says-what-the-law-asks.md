# A Published Product says what the law asks

## The problem

A Shopper must read some facts before they buy. The rule on product safety (EU 2023/988,
article 19) asks for the maker and how to reach them. Real Decreto 3423/2000 asks for the
price for one measure beside the price. Odoo has most Products without these facts, and a
page without them looks finished.

## Decision

**A Product without a Supplier Brand, a Kind or a Content cannot be published.** The rule
stands beside the older ones: a description, an image and a price. The Product page, the
Catalog page and the sheet say what is missing.

- **An Operator cannot take one of these facts from a Published Product.** They can correct it.
- **An import can.** Odoo has the last word on what it sells, so a Product that becomes
  incomplete stays in the shop and in the list of incomplete ones. An Operator completes it in
  any order.
- **A Variant that says its own Content has that one.** “50 ml” and “200 ml” among the choices
  are enough, and the Product needs no Content then.
- **The unit price is never stored.** It follows from the price with its tax, the Content and
  the Kind: 100 g or 100 ml for a cosmetic and a supplement, one kilo or one litre for the
  rest, and one piece for a pack of pieces. A pack below 50 g or 50 ml has none, and neither
  has a pack that is the measure itself.
- **What Google shows is automatic.** It is the title with the Supplier Brand, and the start of
  the text. An Operator can write their own.

The storefront reads all of this from `GET /store/products/:id/information`. The price itself
stays in Medusa's own route, because it depends on the Province.

## Considered options

- **Warn, and publish.** Nobody reads a warning on the tenth Product of a morning.
- **Ask for the maker's address too.** One address serves many Products, so one empty field would
  stop a whole Supplier Brand. The Supplier Brands page shows which ones have no maker.
- **Store the unit price.** It would be wrong after each change of a price, a tax or a Content.

## Consequences

- No Product of the shop can be published before someone fills these facts. The sheet and its
  suggestions exist for that.
- An adviser must confirm the facts for food and supplements, which have rules of their own.

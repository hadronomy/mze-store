# An Operator decides what each attribute is

## The problem

In Odoo, one Product with many Variants is a fast way to type a whole range. An essential
oil can have dozens of scents, and each scent is a Variant. In a shop, a scent is a page of its own: a
Shopper searches for lavender, and reads what lavender does. A lipstick is the other way
round: its colours belong on one page.

Odoo uses the same attribute for both, so no rule about the data can tell them apart.

## Decision

**Each attribute of an Odoo Product has an Attribute Role, and an Operator chooses it.**

- **Own Product**: each value is a Product of its own, with its own page.
- **Choice**: a Shopper selects a value on the page. It shows as colours, buttons or a list.
- **Heading**: it groups the values of a Choice, such as the finish above the colours of a
  lipstick. This is possible only when the Choice decides it.

One pure function, `arrange`, turns the facts of an Odoo Product and its roles into the
Products of the shop. The import uses it, the admin uses it to show the result before an
Operator saves, and the page of a Product uses it for its selectors.

- **The shop suggests, and an Operator accepts.** Until then, each attribute is a Choice. A
  suggestion never changes the shop by itself.
- **A new Product starts as a draft**, like each Product that the import brings.
- **A Product that is divided leaves the shop, and its parts replace it.** When an Operator
  takes the division back, it returns with its texts and its images.
- **Two Variants that a Shopper cannot tell apart are refused.** The Products of that Odoo
  Product stay as they are, and the preview names the problem.
- **The roles and the facts are stored by Odoo Integration Key**, beside the Catalog
  Mapping. A Catalog Mapping also has the part that its Product stands for.

## Considered options

- **Divide the Products in Odoo.** The till, the stock and the purchases use them as they
  are. The web is the only place that needs another shape.
- **A rule for each attribute of the shop**, such as “a scent is always a page”. It is wrong
  for the three scents of one soap.
- **Store the selectors in the Listing.** They follow from the facts and the roles, so a
  second copy could only disagree with them.

## Consequences

- The Undo of an import brings the Products back, and keeps the roles. The next import divides
  them again, until an Operator changes the roles.
- A Shopper with the address of a divided Product needs a way to its parts. The storefront
  must send them there.
- The catalog contract is `mze.odoo.catalog.v3`. The add-on and Medusa must go live together.

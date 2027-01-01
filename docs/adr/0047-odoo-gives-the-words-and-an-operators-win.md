# Odoo gives the words, and an Operator's win

## The problem

The Catalog Import took the title of a Product once, and never the text. So a correction in
Odoo did not reach the web, and each text had to be typed twice. If the import wrote them
each time, it would delete what an Operator wrote for the web.

## Decision

**A Product has each field twice: what the shop shows, and what Odoo said last.** These are
the title, the text and the Supplier Brand.

- **Equal: the field follows Odoo.** A new value applies at once, also on a Published
  Product. It is in the log, and Undo takes it back.
- **Different: the value is the Operator's own.** An import leaves it alone.
- **An empty field that Odoo fills is empty on purpose.** It stays empty.
- **When Odoo says the same as an Operator, the field follows again.**

This is how git merges: a common ancestor and two sides. Nobody must record who wrote a
value, so an edit counts wherever it was made: in the form of Medusa, in its bulk editor, or
in a CSV file.

- **Medusa keeps the title and the text**, in its own fields. Our module `information` keeps
  the Supplier Brand and the three values of Odoo.
- **The list of Supplier Brands is in Odoo.** A brand is its Integration Key, so a new name in
  Odoo is a new name everywhere.
- **Medusa is written first, and what Odoo said last.** After a stop between the two, the shop
  shows the value of Odoo, and the next import finds both sides equal.

The price, the tax, the stock, the SKU and the barcode have one owner, which is Odoo.

## Considered options

- **A mark on each field that an Operator changed.** Each way to edit a Product must then set
  it, and Medusa has many.
- **The own values in a table of ours.** The form of Medusa would show one title, and the shop
  another one.
- **A new value waits for an Operator**, like a big change of price. A wrong word costs less
  than a wrong price, and a queue of words hides the prices in it.

## Consequences

- A value of an Operator that is the same as in Odoo is not protected. It changes with Odoo.
- An import that only brings words below an Operator's own counts as “unchanged”.

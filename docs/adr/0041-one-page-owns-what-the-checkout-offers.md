# One page owns what the checkout offers

## The problem

Medusa has pages for Service Zones and Shipping Options. They do not work for this
shop:

- They show and take a price without tax. A Shopper pays 4.95 €, and the page says
  4.62. A new price needs a calculator, and the tax rate of the Province.
- The page for the areas of a zone knows only countries. It shows 48 Provinces as
  “Spain” 48 times. Its Save writes each one back as the whole country, also when
  nobody changed anything. Every Shopper in Spain then gets the options of that zone.
- They lose the address of a location that had none before, and answer that all is
  well. A new database starts with such a location.

## Decision

**Settings → Shipping & checkout** is the page for zones, delivery prices, the pickup
in the shop, and a Pause for new Orders. It has one route, `/admin/checkout`, which reads and replaces all
of these settings together.

- **An Operator types what a Shopper pays.** The server takes the tax out, with the
  rate that the database has for the Provinces of the zone.
- **A Province is in one zone at most, and a zone has one tax rate.** One price with
  tax cannot stand for two prices without.
- **A save names the revision that the Operator saw.** Two Operators cannot overwrite
  each other. The server writes only what changed, and undoes all of it when a part
  fails.
- **Medusa keeps the data.** The settings are its own Service Zones, Shipping Options,
  prices, stock location and Store. The checkout, the Orders and every other page of the
  admin continue to work with them.
- **The server refuses a Service Zone that covers a whole country**, from any page.

The rules are in `src/checkout/settings.ts`. The page and the server both use that
file, so the page can show what a Shopper gets before anything is saved. A test
compares its answers with those of the checkout.

## Considered options

- **Teach Operators to use the pages of Medusa.** The Save of the areas page cannot be
  made safe with a manual.
- **A module with our own tables.** The checkout of Medusa does not read them, so each
  change would need a copy, and the copy can be late.
- **Store prices with tax.** Medusa can, for a whole currency. It would then read the
  Product prices from Odoo as prices with tax too, and those have none.

## Consequences

- An option with other rules, such as a price for one customer group, does not fit the
  page. The page names it and leaves it alone.
- When somebody changes the tax rate of a zone in Medusa, a Shopper pays the same amount
  for the delivery plus the new tax. The page then shows the new price. When Odoo changes
  it, the price with tax stays (ADR-0045).
- An Operator can delete a zone while its Orders are on their way. Emails and parcels
  therefore read deleted options too.

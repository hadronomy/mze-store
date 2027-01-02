# Medusa backend

Generated with `create-medusa-app` and adapted to this workspace. Installed by
bun, executed by node — [ADR-0001](../../docs/adr/0001-medusa-under-bun-workspaces-on-node.md)
lists the four dependency requirements that produce misleading errors when
missed. It is the one surface here that builds with tsc and emits CommonJS;
[ADR-0012](../../docs/adr/0012-the-medusa-backend-is-a-tsc-island.md) explains
why it is neither bundled nor bundle-able.

## Running it

```sh
bun run mze services start
bun --cwd apps/medusa run db:migrate
bun --cwd apps/medusa run seed
bun --cwd apps/medusa run seed:probe   # development only, see below
bun --cwd apps/medusa run operator:create -e you@example.com -p yourpassword
bun run dev
```

Run these commands from the repository root. The admin URL is
`https://medusa.mze-store.localhost/app`. Only one Medusa process can own that
URL. See the [Portless integration note](../../docs/research/portless-integration.md).

Or run `docker compose up medusa` from the repository root to run the backend in
a container. Compose starts its PostgreSQL, Redis, and migration dependencies.

`bun run dev` needs no Stripe or Resend account: both run on the computer, and
`bun run mze buy` places a paid sample Order. To use a real Stripe test account, save
its key with `bun run mze env set STRIPE_API_KEY`. Compose has no local Stripe, so
payments are off there until you set the key in the shell or in the repository `.env`
file. See
[ADR-0038](../../docs/adr/0038-development-keeps-payments-and-emails-on-the-computer.md).

A deployment also needs an endpoint in the Stripe Dashboard: the public address of
Medusa, then `/hooks/payment/stripe_stripe`, for the event
`payment_intent.succeeded`. Stripe shows the secret of that endpoint, which goes
into `STRIPE_WEBHOOK_SECRET`. The webhook makes the Order when a Shopper pays and
closes the browser. A deployment sends its emails with `RESEND_API_KEY`, from
`EMAIL_FROM`. The Order Confirmation asks the Shopper to answer, so somebody must
read that mailbox. The Order page in the admin shows whether each email went out, and
can send it again to a corrected address. See [ADR-0037](../../docs/adr/0037-the-shop-takes-the-money-at-checkout.md).

Odoo tells Medusa about each sale at the till with a request to `/hooks/odoo`. Both
need the same secret: `ODOO_SIGNAL_SECRET` here, `MZE_MEDUSA_SIGNAL_SECRET` in Odoo.
Without it, the stock comes once each minute. See
[ADR-0043](../../docs/adr/0043-the-web-sells-the-stock-of-this-second.md).

### Operators

In production, the Operators come from Pocket ID. In development, `bun run operator:create`
makes one with a password, and that one can do everything.

Pocket ID needs an OpenID Connect client with these two callback addresses:

- `<MEDUSA_URL>/pocket-id/sign-in`
- `<MEDUSA_URL>/admin/access/proof/callback`

The same client needs a SCIM provider, with the address of Medusa inside the cluster and the
value of `POCKET_ID_SCIM_TOKEN`: `http://<medusa>:9000/scim/v2`.

If Pocket ID is down, set `OPERATOR_PASSWORD_SIGN_IN=true`, start Medusa again, and make a
local Operator in the container, with an email that is not in Pocket ID:
`node_modules/.bin/medusa user -e <email> -p <password>`. Set the switch back to false
after that. See
[ADR-0051](../../docs/adr/0051-operators-come-from-pocket-id.md).

Every address of the admin API has one owner, in `src/access/shop.ts`. After you add a route, or
upgrade Medusa, run `vp run --filter medusa map`. It writes the addresses to
`src/access/admin.gen.ts`, and the type check then names each one that nobody owns. See
[ADR-0062](../../docs/adr/0062-every-address-has-one-owner.md).

### Shoppers

An Account comes in through one route, `POST /store/auth/session`. It reads the public
keys of the Account service at `ACCOUNT_SERVICE_URL`, which is the Storefront. Use the
address inside the cluster. `mze dev` sets it for you. See
[ADR-0014](../../docs/adr/0014-provisioning-and-claim-are-one-act.md).

The Account card on the page of a Customer asks the same service, with requests signed by
`ACCOUNT_SERVICE_KEY`. The Storefront must have the same value. A job finishes the moves to a new
email each hour. See
[ADR-0056](../../docs/adr/0056-an-operator-helps-an-account-and-never-enters-it.md).

### Carriers

An Operator types the account with each Carrier in Settings › Carriers. Medusa asks the Carrier before
it saves one, and again each morning. `CARRIER_ACCOUNTS_KEY` closes the accounts in the database. Use a
random value, and keep a copy of it: without it somebody must type every account again.

With `CARRIERS=pretend`, Medusa asks six pretend companies inside itself. They accept every account,
and refuse a value with `wrong` in it. See
[ADR-0061](../../docs/adr/0061-an-account-with-a-carrier-works-before-it-is-saved.md).

“Who brings it”, on the same page, has one Carrier Rule for each delivery zone. Medusa proposes that
Carrier Service on the packing page. A number that fits several Carriers then goes to the proposed
one, and a number that names its Carrier always wins. A rule stays when its service goes away, but it
proposes nothing until somebody chooses again.

Correos Express and Correos also make the Label. An Operator writes the weight on the packing page, and
Medusa packs the Parcel, prints the Label and opens the next Order. Each computer remembers its own
paper. With the pretend companies, a street with `nowhere` in it shows what a “no” looks like. The
location of the shop needs a telephone. See
[ADR-0063](../../docs/adr/0063-the-carrier-makes-the-label-when-the-box-is-closed.md).

### The address of the admin

`MEDUSA_URL` is the address where an Operator opens the admin. The email of a pickup
has a code that leads there. The phone at the counter must reach that address, and
the Operator must be signed in on it. See
[ADR-0040](../../docs/adr/0040-a-code-opens-the-handover-of-a-parcel.md).

Go through `bun run`, not the `medusa` binary directly: bun links it into this
package's own `node_modules/.bin`, never the workspace root (ADR-0001), so a
path guessed from the root will not resolve. `bun run` still executes it under
node — bun is the package manager here, not the runtime.

`medusa develop` runs from this directory. `medusa start` — what the Docker
image runs — runs from `.medusa/server`, because that is where the compiled
config and the admin bundle live. Starting it from the wrong one fails with
"Could not find index.html in the admin build directory", which is why
`bun run start` is only meaningful after a build, from that directory.

## Compile gate

Run this command from the repository root:

```sh
bun run check
```

CI runs the same command. The Medusa task runs `medusa build`, which generates
`.medusa/types` and compiles the backend and the admin dashboard. It then runs
`tsc --noEmit` for the backend and again for the admin, because `medusa build`
does not type-check the admin or the integration tests.

## The seed

`bun --cwd apps/medusa run seed` creates the Spanish territory model in the
database:

- One Region for Spain.
- Tax Regions for peninsular VAT and for Canarian IGIC. Their rates are a start: the
  first Catalog Import brings those of Odoo ([ADR-0045](../../docs/adr/0045-odoo-decides-the-tax.md)).
- Two Service Zones, each one scoped to Provinces.

It creates nothing that a Shopper sees, so it is safe against any database. A
deployment does not need it: `db:migrate` creates the same model through a
migration script. Use this command against a database you are working on.

`bun --cwd apps/medusa run seed:probe` adds a Product, a Variant with a price,
and a publishable API key. Together they read a price back from the Store API.

**CAUTION: Do not run `bun --cwd apps/medusa run seed:probe` against a live
store.** The Product is published and it is in the Sales Channel, so a Shopper
sees it and can buy it. Use it on a development or a test database. The two
commands are separate for this reason: one carries the tax model, which is
policy, and the other carries a fixture.

[ADR-0005](../../docs/adr/0005-canarias-is-a-province-not-a-region.md) gives the
reason for this shape. `src/territory/spain.ts` holds the rates and the Province
lists that a new database starts from.

**The database is authoritative, not the code.** See
[ADR-0019](../../docs/adr/0019-the-database-owns-the-territory-model.md). After
the first seed, an Operator owns the model in the admin. **Settings → Tax
Regions** edits a rate, adds a Province, or adds an override. Nothing reads
`spain.ts` at run time. A
rate changes by law on a date that a release cannot predict, so an Operator
changes it in a form and not through a deploy. The seed never writes over that
edit.

**CAUTION: Before a Shopper can pay, finish the list at the top of Settings →
Shipping & checkout.** The first delivery prices are examples: 4.95 € in Canarias
and 9.95 € on the peninsula and Baleares, with tax. The shop has no address yet, and
a Shopper who collects an Order needs one.

**CAUTION: Before a Shopper sees a price, a gestor must approve the rate that
the admin shows.** EU law puts tax in the displayed price. A wrong rate is
therefore a wrong price for the Shopper. You cannot correct it in the accounts
later.

You can run either command as many times as you want. Each one finds a piece by
something stable before it creates that piece. A second run therefore creates
nothing, and a run against a database that has some of the model creates the
rest.

The seed creates, but it does not correct. It keeps a Region, a rate, or a
Service Zone that you edited in the admin. To put the model back, edit it in the
admin.

This matters because a deployment runs the model too, through
`src/migration-scripts/001-spanish-territory.ts`. A seed that put back what an
Operator removed would undo that Operator. It cannot tell a Province you took
out from one it never added, so it leaves an existing Service Zone alone.

## A deployment creates the model for itself

`medusa db:migrate` runs the files in `src/migration-scripts/` after it migrates
the schema, so `docker compose up` needs no seed step. Medusa records each file
by name in `script_migrations` and never runs it again. A script that throws is
not recorded, and the next `db:migrate` runs it again.

Two things follow. A deployment starts no second application to write nothing,
because the scripts run in the process that is already migrating. A release
after the first cannot fail on the seed, because there is nothing left to run.

A later change to the model is a new file beside the first, and not an edit to
it. The file name is the record, so a rename runs the script again against every
database that already has it.

To see the result that the model exists to prove, run both seeds. Then start the
backend and run this command:

```sh
curl "http://localhost:9000/store/products?handle=tax-model-probe&country_code=es&province=es-tf&fields=*variants.calculated_price" \
  -H "x-publishable-api-key: <the key that seed:probe prints>"
```

On a database that only the seeds have touched, `calculated_amount_with_tax`
returns 107 for a stored price of 100. Change `es-tf` to `es-m`, and it
returns 121. The Variant, the Region, and the stored price are the same in
both requests. A store whose rates an Operator has since edited returns the
rates that the admin shows.

An Operator owns the model in the admin, and needs no release to change it:

- **Settings → Tax Regions** edits a rate, adds a Province such as `es-ce`, and
  adds an override for a Product.
- **Settings → Shipping & checkout** edits the Service Zones, the Provinces in each
  one, and the delivery prices with tax. See [The checkout page](#the-checkout-page).
- **Settings → Regions** edits the currency and the payment providers.
- The price of a Variant is the number that both Provinces compute from.

## The checkout page

**Settings → Shipping & checkout** has everything that an Operator decides about the
checkout: zones and delivery prices, pickup in the shop with its address and opening
hours, and a pause for new Orders. It also says if payments and emails work.

The right side shows what a Shopper gets, for any Province and any amount in the
Cart. It follows each key, before anything is saved. One bar at the bottom lists the
changes, and Save applies all of them or none.

Do not use **Settings → Locations & Shipping** for the areas of a zone. That page
knows only countries, so the server refuses what it saves. See
[ADR-0041](../../docs/adr/0041-one-page-owns-what-the-checkout-offers.md).

A zone can say **Closed, because Odoo has no tax for it**. The checkout then refuses a
payment there, and **Settings → Odoo** says what to correct. `GET /store/checkout` lists
these Provinces in `no_delivery_to`, so the storefront can tell a Shopper in time. The
zone opens alone with the next import after the correction.

## The Catalog page

**Products > Catalog** in the admin brings Odoo into the shop. The top of the
page has what waits for an Operator: prices to approve, Products that would leave, drafts to publish, and
Products to correct in Odoo. Below is the log of every import. A card on each
Product shows the same for that Product.

- **Import from Odoo** starts at once. **See changes first** shows what an import
  would do, and writes nothing.
- **Undo** takes the latest import back, and switches Automatic off. The next import
  makes the same changes again, unless somebody corrects Odoo first.
- **Search** (press `/`) and the filters act on the whole page. They are in the
  address, so a link opens the same result. A filter about an import, such as its
  date or its Operator, leaves only the log.

- **Information** is the second tab: a sheet to fill the Supplier Brand, the Kind, the
  Latin name and the Content of many Products.

A Product without a Supplier Brand, a Kind or a Content cannot be published, and a Published
Product keeps them. `GET /store/products/:id/information` gives the storefront these facts, the
maker, the selectors of each option, the measure of the unit price, and the rest of the Range.
See [ADR-0048](../../docs/adr/0048-a-published-product-says-what-the-law-asks.md).

The page uses the query client and the router of the Medusa dashboard. Keep
`@tanstack/react-query` and `react-router-dom` at the versions that
`@medusajs/dashboard` has. `integration-tests/admin-packages.spec.ts` fails when
they differ.

## Pictures

A live shop keeps its pictures in a bucket with the S3 protocol, and refuses to start without one.
We use Cloudflare R2:

1. Create a bucket, and give it a public domain such as `imagenes.example.com`. That is `S3_PUBLIC_URL`.
2. Create an API token with **Object Read & Write** for this bucket only. It gives `S3_ACCESS_KEY_ID`,
   `S3_SECRET_ACCESS_KEY` and `S3_ENDPOINT`.

Everyone can read a file of this bucket who knows its address. Medusa also puts the CSV file of a
product export there, under a name that nobody can guess. Development needs no bucket and keeps the
files in `apps/medusa/static`.

## Search

`src/search/product.ts` declares what a Shopper can search, filter and sort. The index is in the
same PostgreSQL, and events keep it up to date. The storefront asks `POST /store/search`:

```json
{
  "entity": "product",
  "filters": { "q": "jabon", "supplier_brand": ["Florsol"] },
  "search_options": { "facets": ["supplier_brand", "kind"], "disjunctive_facets": true }
}
```

`medusa db:migrate` creates the index, and the first start fills it. See
[ADR-0049](../../docs/adr/0049-the-shop-searches-in-postgresql.md).

## Orders in Odoo

Each paid Order goes to Odoo at once, and Odoo makes the sale and the Invoice. The Parcels,
refunds, and the cancellation follow it. The checkout never waits for that. When Odoo is
away, Medusa tries again each minute, and no Order is there twice. See
[ADR-0044](../../docs/adr/0044-every-paid-order-reaches-odoo-once.md).

The Shopper then gets the Invoice by email, as a PDF. A refund brings a credit note the same
way. Medusa draws the document from what Odoo says and keeps no copy.

The page of an Order has a card **Odoo**. It shows the sale, each Parcel, and each refund, and
opens their Invoices as a PDF. When Odoo refuses something, the card says why. Correct it, then
press **Try again**. The card **Emails** sends an Invoice again.

An Operator hears of a refusal at once, by the bell and by email. An Order that waits for
Odoo, or an Invoice that does not leave, is worth a message after one hour.

## The Odoo page

**Settings > Odoo** says if the shop agrees with Odoo, and what an Operator must do
when it does not. A scheduled job checks Odoo every five minutes while **Automatic** is
on. **Check now** does not wait for it.

The graph has one line for each check of the last 24 hours. A short green line found
nothing new. A tall one shows how many Products changed. A red one goes down: Odoo did
not answer, or the shop could not use the answer. Nothing is there while Automatic was
off. Point at a line, or use the arrow keys, to read it.

An email tells every Operator about a silence of one hour, and about a refused key. For
the reasons, read
[ADR-0042](../../docs/adr/0042-the-shop-follows-odoo-by-itself.md).

The stock has its own line. “Live” means that Odoo tells each change at once. “Each
minute” means that no such message came for a day in which the stock changed. **Pieces that
stay for the till** is the Keep-back. An Order that the shop cannot fill is at the top of
the page, in the bell and in an email. See
[ADR-0043](../../docs/adr/0043-the-web-sells-the-stock-of-this-second.md).

## Erasure

An hourly job, `src/jobs/forget.ts`, forgets who asked for it, the buyers of Orders that are three
years old, and the Carts that somebody left a month ago.
[ADR-0057](../../docs/adr/0057-an-erasure-empties-every-place-and-seals-one-copy.md) says what stays
and why.

Before a person goes, Medusa closes one copy for a judge. A deployment needs the key that closes it:

```sh
age-keygen -pq -o key.txt      # prints the public half, age1pq1…
```

The public half goes into `SEALED_COPY_RECIPIENT`. The file `key.txt` opens every copy, so it never
goes to a server: keep two of it offline, in two places. To open a copy, `age --decrypt -i key.txt`.

A module that keeps a name, an address or an email needs its own place in `src/erasure/places`. The
test `erasure.spec.ts` searches every column of the database, so it fails until the place is there.

In the admin, the card "Personal data" on a Customer says what the shop knows about that person,
starts an Erasure or stops it, and downloads a page with everything for a person who asks. The list
is in Settings, under "Erasures". Medusa's own "Delete" on a Customer is refused, because it only
hides the row. Three Abilities guard this: "Forget a person", "Export private data", and "Take a
Sealed Copy, for a judge", which only administrators have at the start.

After you restore a backup, set every Erasure Request that ended since that backup to `waiting`
again, before the shop opens. The backup still has those people.

## Tests

```sh
bun run test
```

The suite uses jest, because Medusa's test utilities are jest-based and this app
is a CJS island (ADR-0012). It is the only suite in the workspace today. The
storefront brings vitest later, and the two do not merge.

The payment tests go from a Cart to a paid Order. They need no Stripe account:
`integration-tests/utils/stripe.ts` starts Emulate, brings every Stripe request
to it, and signs the webhooks. No request reaches Stripe. See the
[Emulate research note](../../docs/research/emulate-stripe-integration.md) for
what Emulate can do.

`integration-tests/http/` is the seam that every later phase extends.
`medusaIntegrationTestRunner` boots the real app against a real database. A
passing suite is therefore proof that the backend builds, migrates, and serves.
It needs PostgreSQL and Redis, and it creates and drops one database for each jest
worker.

Each jest worker also gets a Redis database of its own, and
`integration-tests/setup.js` numbers them from 1. The suite flushes that database
before the backend starts. Database 0 holds the state of `medusa develop`, and no
worker can reach it. See `.env.test`.

The runner disables the admin dashboard, so a test cannot reach `/app`. You
verify that one when you run the backend.

`ioredis` is pinned to the exact version that Medusa resolves, for the same
reason that ADR-0001 forbids a direct `@mikro-orm/*`: the test client and the
modules under test must use one copy of the driver, and not two.

## Dependencies that nothing here imports

`@medusajs/dashboard` looks unused — nothing here imports it — but it is a fifth
member of ADR-0001's list of dependencies you must declare anyway. The generated
admin entry does `@import "@medusajs/dashboard/css"`, resolved from this
directory rather than from the bundler's, so under bun's isolated layout dropping
it fails the build with `ENOENT ... '@medusajs/dashboard/css'`. `@medusajs/admin-shared` and
`@medusajs/cloud` are declared for the same reason.

Admin extensions will additionally want `@medusajs/ui` and a
`@tanstack/react-query` matching the dashboard's pinned copy; the phase that adds
an extension adds those with it, rather than carrying them unused now.

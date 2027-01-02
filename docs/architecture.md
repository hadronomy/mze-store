# Architecture

Vocabulary in [`CONTEXT.md`](../CONTEXT.md). Decisions and their reasoning in [`docs/adr/`](./adr/) — this document describes the shape, not why it was chosen.

## Layout

```
mze-store/
├── mise.toml                  tool versions (node, bun)
├── vite.config.ts             Vite+ workspace config
├── apps/
│   ├── medusa/                Medusa backend + admin   CJS, module: NodeNext
│   └── storefront/            TanStack Start           ESM, moduleResolution: Bundler
├── packages/
│   ├── medusa-sdk/            server half (holds token) + client half (calls server fns)
│   ├── auth/                  better-auth — source of record for Accounts
│   ├── db/                    Drizzle — better-auth tables only, `auth` schema
│   ├── design-tokens/         pure-TS design tokens; CSS generated from them
│   ├── territory/             Province identity data and input schemas
│   ├── odoo-bridge/           reads the Odoo catalog through one contract
│   ├── catalog/               decides what an import changes in the shop
│   ├── access/                decides what an Operator can do
│   ├── carriers/              knows the companies that bring Parcels, and their pages
│   ├── ui/                    shadcn primitives
│   ├── env/                   validated environment
│   └── config/                shared tsconfig base
└── tooling/
    └── lint/                  the lint rules that the shared preset lacks
```

**The two apps cannot share a tsconfig.** Medusa needs CJS, `NodeNext` resolution, and decorators; the storefront needs ESM and `Bundler`. `packages/config` carries only the strictness flags they agree on; each app overrides module resolution. Unifying these is the most likely way to break the workspace — and it has been tested, not assumed. See ADR-0012.

**Only pure-TypeScript packages may be imported by both apps.** Anything the backend imports must emit CJS. Anything with runtime code or JSX picks a side. See ADR-0011 and ADR-0012.

## Build toolchain

Three surfaces use Vite+ / rolldown. Medusa admin and backend use separate toolchains.

| Surface                   | Tool                               | Output                                  |
| ------------------------- | ---------------------------------- | --------------------------------------- |
| Storefront                | Vite+ / rolldown                   | bundled ESM                             |
| `packages/*`              | Vite+ / rolldown                   | ESM, plus CJS if the backend imports it |
| Medusa admin + extensions | `@medusajs/admin-bundler` (Vite 5) | bundled                                 |
| Medusa backend            | TypeScript compiler API            | **unbundled, file-per-file CJS**        |

The backend is neither bundled nor bundle-able: Medusa discovers routes, subscribers, jobs, workflows, and modules by walking the file tree at runtime. ADR-0012 has the reasoning and the failed ESM experiment.

Admin extensions — widgets and custom pages under `apps/medusa/src/admin/` — ride Medusa's Vite 5 bundler, tunable through `admin.vite()` in `medusa-config`. They are a genuine product surface, not just configuration, and no scope decision has been taken on them yet.

## Request paths

Two paths, distinguished by one question: does this request carry credentials?

```
Public catalog read
  browser ──────────────────────────────────► Medusa /store/*
                                              (publishable key, cacheable)

Anything credentialed
  browser ──► storefront server ────────────► Medusa /store/*
              │                                (Bearer, minted server-side)
              └─ better-auth session (HttpOnly)
```

The Medusa token never reaches the browser. The storefront server mints it from the better-auth session, caches it in-process for ~15 minutes keyed by session token, and evicts on sign-out. See ADR-0004.

## Identity

The Account **proves**; commerce alone **signs**. No shared signing key, ever — ADR-0013 explains why the tempting alternative is rejected.

```
better-auth                     POST /store/auth/session   (one call, atomic)
 Account                    ──►  ├─ verify better-auth JWT over JWKS
 email verification              ├─ Provisioning: find or create the Customer
 sessions                        ├─ bind app_metadata → actor_id
                                 ├─ Claim: bring the Guest Orders of the email
                                 └─ mint Medusa token  ──►  usable immediately
```

Medusa's two-phase identity model — authenticated but unable to act — stays behind that route. The storefront never sees it. See ADR-0014.

**Field ownership** splits at identity versus profile: email projects down from the Account on every exchange; name, phone, and addresses belong to the Customer and are never overwritten. See ADR-0003.

**Claims** run at each exchange, not as a post-purchase prompt. A person with an Account can still buy as a guest, and finds that Order the next time.

Operators come from Pocket ID: SCIM brings the people and their groups, and they sign in
there with a passkey. See ADR-0051.

A Shopper can complete a purchase with no Account at all. Nothing in the buying path may assume an authenticated Shopper. See ADR-0008.

## Territory resolution

Region, Tax Region, and Service Zone vary independently. Resolution order on first request:

1. **Country** from the URL prefix (`/es/`, `/fr/`) → selects the Region → currency and payment methods.
2. **Province** from geo-IP, defaulting to Canarias → selects the Tax Region → the tax-inclusive price shown, and the Service Zone → available shipping.
3. Both are held in cookies and surfaced as visible controls.

Each Service Zone has a Shipping Option for delivery, free from an amount that an
Operator sets. The pickup zone lets a Shopper in Canarias collect an Order in the
shop. A Cart can start a payment only when it is ready: an email, a name, an
address whose postal code is in its Province, and a Shipping Option. The rule is
in `apps/medusa/src/checkout/readiness.ts`, and it runs again when the Cart
becomes an Order.

Province must be resolved _before first paint_, because displayed prices include tax and IGIC differs from VAT. See ADR-0005.

## Stock

```
Odoo ──Stock Signal──► POST /hooks/odoo ──► Stock Reading ──► Online Allocation ◄──reserves── Cart
 till, purchasing,      “it changed”         of all Variants     free − Keep-back     when its payment
 returns                                     at once, and                             opens, 15 minutes
                                             each minute
```

Medusa reserves against the Online Allocation only, never shop-floor stock. Reservations require the distributed lock provider to be correct. ADR-0009 says who owns the stock, and ADR-0043 how a sale at the till reaches the web in less than a second.

`apps/medusa/src/stock` has one file for each part: `allocation` is the arithmetic, `shelves` writes the numbers, `reading` and `signal` bring them, `reservation` keeps pieces for an open payment, and `shortages` finds the Orders that the shop cannot fill.

## Orders, invoicing, and the ERP

Odoo is the ERP for fulfilment, accounting, and invoice **issuance**. Medusa owns everything the Shopper touches.

```
checkout ──► Order ──payment capture──► Sync Record ──► Odoo
 (never                                  durable,        issues Invoice
  touches                                retryable,      (series, hash chain,
  Odoo)                                  visible          AEAT / Veri*Factu)
                                                              │
   Shopper ◄── PDF ◄── Takumi render ◄── invoice payload ◄────┘
              (per request, never stored)
```

`apps/medusa/src/orders` has one file for each part: `news` finds what happened and is not written down, `request` writes what Odoo gets, `cents` makes the lines add up, and `follow` brings it all to Odoo. ADR-0044 says why nothing gets lost and nothing happens twice.

The renderer reads the same design tokens as the Storefront, so the document a Shopper keeps and the shop they bought it in cannot drift apart. See ADR-0023.

Three rules hold this together:

1. **Checkout never touches Odoo.** A sale must not depend on ERP uptime. What the Shopper gets at checkout is an Order Confirmation, which is not a fiscal document.
2. **Odoo owns every number; Medusa owns only pixels.** The renderer's sole input is Odoo's invoice payload — it has no access to Medusa's Order data, structurally, so it cannot drift from what was declared to AEAT.
3. **Nothing rendered is ever stored.** Corrections propagate with no invalidation logic, and the erasure purge has no rendered artifacts to chase.

See ADR-0017 for the issue/deliver split, ADR-0023 for the renderer, and ADR-0018 for why rendering works this way.

Veri\*Factu becomes mandatory before 6 October 2028 ([RDL 43/2026](https://www.boe.es/buscar/doc.php?id=BOE-A-2026-27040)). Compliance is a vendor dependency on Odoo's `l10n_es_edi_verifactu`, not something this codebase implements.

## Catalog import

Odoo decides what the shop sells. An Operator decides how it looks and when it is
out.

```
Odoo ── mze_medusa_bridge ──► OdooBridge ──► Import ──► Shop (Medusa)
          private JSON-2      typed pages      │
                                               └──► History (catalog_import, catalog_mapping)

POST /admin/catalog/imports   starts an import, or returns the one that runs
     { "approve": […] }       and uses the prices that waited
POST /admin/catalog/imports/:id/undo   takes the latest one back
GET  /admin/catalog           what waits for an Operator
GET  /admin/catalog/preview   what an import would change now
GET  /admin/catalog/imports   the log, also for one Product or a name
GET  /admin/catalog/imports/latest   the latest one: counts, and a reason for each problem
GET  /admin/odoo              how the connection is, and how the last 24 hours were
POST /admin/odoo              { "automatic": true | false }
POST /admin/odoo/stock        { "keep_back": 1 }
```

The job `follow-odoo` starts an import every five minutes while Automatic is on. The bell
and an email tell Operators what it cannot do alone. See ADR-0042.

Medusa's own status and button publish a Product. A hook on Medusa's product
workflows refuses one that is incomplete, and says what is missing. ADR-0048 says
which facts it must have.

An import compares two Listings, the live one and the wanted one, and writes the
difference. `packages/catalog` decides and does not know Medusa.
`apps/medusa/src/catalog` gives it Medusa as a `Shop`: each write is a Medusa
workflow, so events, hooks and links all work. The Store API and the Cart never
call Odoo. See ADR-0035 for the contract and ADR-0036 for the import.

## Layer discipline

Medusa's rule, and it is not optional:

```
Module (data + CRUD)  →  Workflow (business logic, compensation)  →  API route (HTTP)  →  Storefront
```

Mutations go through workflows. Routes validate and delegate. Business logic in a route is a defect, not a shortcut. Custom endpoints belong under `apps/medusa/src/api/admin/*` or `apps/medusa/src/api/store/*` — there is no parallel API layer. See ADR-0002.

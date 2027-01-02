# MZE Store

An online storefront for a physical shop selling from the Canary Islands into Spain and the wider EU. Commerce runs on Medusa; the shop floor runs on Odoo.

The shop resells other manufacturers' goods and makes none of its own. That fact shapes more of the vocabulary than it looks: "brand" means two different things here, and the shop does not own its own product photography.

Three separate systems in this project each ship a table called `user`, meaning three different things. The vocabulary below exists mostly to stop that ambiguity from leaking into conversation and code.

## The name

The shop is **MIZONA ECOLÓGICA**, always in capital letters and with the accent. This is a rule of the brand, for every email, page, label and document.
_Avoid_: Mizona, Mizona Ecológica, MIZONA ECOLOGICA

## Language

### People

**Shopper**:
A human browsing or buying. Deliberately informal — used when the distinction between Customer and Account doesn't matter yet.

**Customer**:
The commerce record of a buyer, with or without a sign-in identity. Every order has exactly one.
_Avoid_: client, buyer, account, user

**Account**:
The identity a Shopper signs in with. Owns credentials, verification state, and sessions. A Customer may exist without one.
_Avoid_: user, login, profile, membership

**Sign-in Code**:
Six digits that the Account service sends to a mailbox. To type them proves the mailbox, opens the Account, and makes one if there is none. An Account has no password.
_Avoid_: OTP, PIN, password, pickup code

**Operator**:
Staff who administer the store through the admin dashboard. Never a Shopper. Pocket ID owns their identity and their groups.
_Avoid_: user, admin user, staff, employee

### Access

**Ability**:
One thing that an Operator or a Program can do, such as “Give money back”. The code declares it, with the addresses that it opens. Nobody can make one on the Access page.
_Avoid_: permission, privilege, scope

**Operator Group**:
A group of Operators in Pocket ID, such as Tienda. Pocket ID owns who is in it, and the Access page owns what it can do.
_Avoid_: role, team

**Access Policy**:
What each Operator Group can do. Each save makes a new version, and a version never changes. To undo is to put an older version back.
_Avoid_: permissions, roles, settings

**Loan**:
An Ability that one Operator has for a short time, without a change of their Operator Group. It ends by itself.
_Avoid_: temporary permission, elevation

**Program**:
Something that uses the admin API with a key, such as a weekly report. It has its own Abilities, and an end date.
_Avoid_: API key, integration, service account

### Buying

**Cart**:
A Shopper's in-progress selection. Mutable, expires, has no financial meaning.

**Order**:
A completed purchase. Immutable once placed.
_Avoid_: purchase, transaction, sale

**Guest Order**:
An Order placed without an Account, identified only by email.

**Provisioning**:
Binding an Account to the Customer it will act as. Finds its Customer or creates one; both paths end with the Account able to act.

**Claim**:
Moving the Guest Orders of a mailbox to the Customer of the Account that proved it. Not a separate feature from Provisioning; it runs in the same act, at each Token Exchange.
_Avoid_: merge, link, migration

**Move**:
An Account on its way to another email, asked for by an Operator because its person lost the mailbox of before. The new mailbox confirms, the one of before can stop it, and it takes three days.
_Avoid_: email change (the person does that one alone), transfer, migration

**Token Exchange**:
Trading proof of an Account's identity for a token that can act as its Customer. The Account proves; commerce alone signs.
_Avoid_: token swap, minting, login, handoff

**Variant**:
The specific purchasable thing a Shopper adds to a Cart — a size, a colour, a configuration. Stock and price attach here, never to the Product.
_Avoid_: SKU (the SKU is the _code identifying_ a Variant, not the Variant)

**Product**:
The presentation grouping a Shopper browses. Holds description, imagery, and options. Cannot itself be bought.

### Territory

Three concepts that all sound like "where the Shopper is" and are routinely confused. They vary independently.

**Region**:
Which currency a Shopper pays in and which payment methods they see, scoped to a set of countries. A country belongs to exactly one.
_Avoid_: market, territory, locale, zone

**Tax Region**:
A rule set determining what tax applies, resolvable down to a single Province. Independent of Region — one Region can contain several.
_Avoid_: tax zone, VAT zone

**Tax Class**:
The taxes of a Product in every Tax Region, such as “IGIC 3 % · IVA 10 %”. Odoo decides them, and Products with the same taxes share one class. Medusa keeps a class as a Product Type.
_Avoid_: tax category, Product Type (outside code), tax override

**Untaxed Province**:
A Province for which Odoo has no tax rule that the shop can use. The web does not deliver there, because Odoo would refuse the paid Order.
_Avoid_: blocked Province, excluded Province

**Service Zone**:
The geographic area a given set of shipping options serves, resolvable down to a single Province. Independent of both Region and Tax Region. A Province is in one zone at most, and all Provinces of a zone have the same tax rate.
_Avoid_: shipping zone, delivery area

**Shipping Option**:
One way to receive an Order inside a Service Zone, with its price: a carrier brings it, or the Shopper collects it in the shop. An Operator owns the prices, and types them with the tax inside.
_Avoid_: shipping method (Medusa's word for the option that one Cart chose), delivery type

**Province**:
An ISO 3166-2 subdivision. The finest granularity at which tax and shipping differ, and the reason Canarias cannot be modelled as its own Region — it shares country code `ES` with the peninsula.
Application interfaces use the full lower-case form, such as `es-tf`.

**Territory Declaration**:
The declared set of Regions, Tax Regions, and Service Zones for one country, with the rate each Tax Region starts with. A starting state, never the policy: once a Declaration has been applied, the database is authoritative. An Operator owns the rows, and Odoo owns the rates as soon as the shop follows it.
_Avoid_: territory model (ADR-0019 uses that for the whole thing, constants and rows together), seed (the act of applying a Declaration, not the thing applied), territory config, tax config

### Invoicing

Two verbs that sound interchangeable and are not. Conflating them is how a storefront accidentally acquires a fiscal obligation.

**Issue**:
Creating the legal fiscal record for a sale — assigning its series number, chaining its hash, declaring it to the tax authority. Only the ERP issues.
_Avoid_: generate, create, raise

**Deliver**:
Putting an already-issued Invoice in front of the Shopper — emailing it, listing it in their account, serving a re-download. Only commerce delivers.
_Avoid_: send, issue, provide

**Invoice**:
The issued fiscal document for a sale. Distinct from an Order: an Order is the operational record of what was bought, an Invoice is the accounting record of what was charged. They have different owners and different retention.

**Order number**:
The six random digits that name an Order to people: on the phone, in an email, in the admin. A name and never a secret, so it opens nothing by itself.
_Avoid_: Order ID (that is Medusa's internal key), display ID

**Order Confirmation**:
The email a Shopper receives when their Cart becomes an Order, one for each Order. Not a fiscal document and never an Invoice — it arrives before one exists.

**Parcel**:
What an Operator prepared for a Shopper: a whole Order, a part of it, or several Orders of one person in one box. Medusa has a fulfillment for each Order inside. It leaves with a Carrier, or waits in the shop.
_Avoid_: fulfillment (outside code), shipment, package

**Packed, Taken**:
The two moments before a Parcel is on the way. It is Packed when an Operator closed the box, and Taken when the Carrier has it. The Shopper hears of the second one.
_Avoid_: fulfilled, shipped (outside code that talks to Medusa)

**Carrier**:
A company that brings Parcels to Shoppers, such as Correos Express. The shop has its own contract with each one.
_Avoid_: courier, shipping provider, transportista (outside Spanish texts)

**Carrier Account**:
What a Carrier gives to the shop to sign in with: a user and a password, or a key, and the codes of the contract. The Carrier has accepted it at least once. Nobody can read its secrets again.
_Avoid_: credentials, integration, connection

**Carrier Service**:
One way in which a Carrier brings a Parcel, with the name that the Carrier uses, such as Canarias Marítimo. The contract of the shop has some of them. Never a Shipping Option, which is what a Shopper chooses.
_Avoid_: shipping method, product

**Carrier Rule**:
The Carrier Service that Medusa proposes for the Parcels to one delivery zone. An Operator chooses it, and can still send a Parcel with another Carrier: the sticker on the box decides.
_Avoid_: default carrier, routing, assignment

**Parcel Number**:
The number that a Carrier gives to one Parcel. It is on the label, and it opens the page of the Carrier. Never the Order number.
_Avoid_: tracking number (outside code that talks to Medusa), reference

**Label**:
What the box has on it for the Carrier: the address, the Parcel Number and its barcode. The Carrier makes it when Medusa asks, and every box of a Parcel has one. A Carrier that Medusa cannot ask has a sticker, which a person brings with its number.
_Avoid_: shipping document, waybill, AWB

**Pause**:
A time when the shop takes no new Orders, such as a holiday. It ends on a day that an Operator chose, or when they end it. A Shopper still sees the shop, and a payment that already started can still end in an Order.
_Avoid_: closed, maintenance, vacation mode

**Handover**:
The moment when an Operator gives a Parcel to the Shopper in the shop. The Shopper shows the code of their email, and the Operator scans it.
_Avoid_: delivery, collection

### Catalog

**Listing**:
Everything that the shop sells at one moment: all Products and Variants with their prices and codes. The live Listing is what Medusa has now, the wanted one is what an import aims at.
_Avoid_: snapshot, catalog state, target state

**Catalog Import**:
One read of the whole Odoo catalog, and everything it changed in the shop. It brings the live Listing to the wanted one, and reports the Products that it could not take.
_Avoid_: sync, synchronization, job

**Price Proposal**:
A price from Odoo that the shop does not use until an Operator approves it. Every new Variant of a Published Product starts with one. So does a price that changes by 30 % or more, or goes away, while its Product is published.
_Avoid_: pending price, waiting price, override

**Exit Proposal**:
A Product that Odoo does not sell any more, and that Shoppers can still buy until an Operator agrees that it leaves. It exists only when more than 10 Published Products would leave the shop in one Catalog Import, because so many at once can be a mistake.
_Avoid_: pending removal, soft delete, orphan

**Catalog Mapping**:
The pair of one Odoo record and the one Medusa record that stands for it.
_Avoid_: link, external ID, reference

**Own value**:
A title, a text, a Supplier Brand or a list of images that an Operator gave, and that differs from what Odoo says. An import leaves it alone. Every other value follows Odoo.
_Avoid_: override, manual value, locked field

**Kind**:
What a Product is for the law: a cosmetic, a food, a supplement or something else. It decides which facts a Shopper must see, and the amount that the unit price is for.
_Avoid_: product type (Medusa keeps the Tax Class there), category

**Content**:
How much is in one pack, in millilitres, grams or pieces. The unit price comes from it.
_Avoid_: size, net weight, volume, quantity

**Unit price**:
What 100 ml, 100 g, a litre, a kilo or a piece of a Product costs, with the tax. The shop counts it from the price, the Content and the Kind, and never stores it.
_Avoid_: base price, price per unit

**Snippet**:
The title and the text that a search engine shows of a Product page. It is automatic until an Operator writes their own.
_Avoid_: SEO fields, meta description, meta title

**Attribute Role**:
What one attribute of an Odoo Product is in the shop. An Operator decides it for each Product. It is one of three: **Own Product** (each value is a Product with its own page), **Choice** (a Shopper selects a value on the page) or **Heading** (it groups the values of a Choice, such as the finish above the colours of a lipstick).
_Avoid_: split rule, attribute type, variant mode

**Range**:
The Products of the shop that come from one Odoo Product, because one of its attributes has the role Own Product. A Product page links to the others of its Range.
_Avoid_: family, group, collection, parent product

**Odoo Integration Key**:
An immutable UUID on an Odoo Product or Variant. It says which record this is. It is not a SKU and it is not an API key.
_Avoid_: external ID, source ID, product code

**Bridge Contract**:
The request and response of one Odoo method that the bridge addon gives, with a version. The first one is `mze.odoo.catalog.v1`.
_Avoid_: generic RPC, raw Odoo record, integration payload

**Source Revision**:
The latest change of anything that a Shopper would notice about an Odoo Product, and the ID of that Product. It is the cursor between two pages of the catalog.
_Avoid_: sync token, checkpoint token, version number

**Private Odoo Route**:
The Odoo address that only our own network reaches. The public customer address is never one.
_Avoid_: public API, customer route, external route

**Service User**:
The Odoo user that owns the API key of the bridge. It can read the bridge and nothing else.
_Avoid_: integration user, bot user, system user

### Erasure

**Erasure**:
Forgetting a Shopper in every place of the shop, because they asked. Not a deletion — the Account goes, the Customer becomes a Tombstone, and the Orders stay without their buyer. What the law keeps goes into a Sealed Copy first.
_Avoid_: deletion, removal, GDPR delete, purge

**Erasure Request**:
A durable record that somebody asked for an Erasure, and how far it got. It waits three days, and the person can stop it in that time. Nothing deletes it, because it is the proof.
_Avoid_: deletion ticket, GDPR request

**Place**:
One part of the shop that knows people, such as the Parcels or the emails. It can say what it has about a person, and forget it. An Erasure is all of them, one after the other.
_Avoid_: data source, eraser, handler

**Trace**:
Where one person is in the shop: their Customers, Orders, Carts and email. An Erasure Request keeps it only while it works.
_Avoid_: footprint, profile

**Sealed Copy**:
What a Place knew before an Erasure, in one file that Medusa can close and cannot open. The shop has the other key offline, for a judge. It is destroyed five years after the last Order.
_Avoid_: backup, archive, blocked data, envelope

**Tombstone**:
A Customer whose personal fields are empty but whose row survives, so Orders that reference it stay intact.

**Retention Window**:
How long an Order knows its buyer: three years after its last Parcel, as long as the legal guarantee. After that the Order stays and the buyer goes, also if nobody asked.

### Stock

**Sync Record**:
One thing that happened to a paid Order and that the ERP must hear of, with how far that got. An Order has one for itself, and one for each Parcel that left, each refund, and its cancellation. Exists for the same reason as an Erasure Request — a crossing between systems with financial consequences needs a retry anchor and something an Operator can look at, not an event that vanishes.
_Avoid_: sync job, push, outbox

**Online Allocation**:
The portion of true stock that the web can sell: the free pieces in the ERP without the Keep-back. Commerce reserves against this and never against the shop floor.
_Avoid_: buffer, quota, available stock

**Keep-back**:
The pieces of each Variant that stay for the till. One number for the whole shop, and an Operator owns it.
_Avoid_: safety stock, buffer, reserve

**Stock Reading**:
One answer of Odoo with the free pieces of every Variant, and everything it changed in the shop.
_Avoid_: sync, stock import, poll

**Stock Signal**:
The message from Odoo that its stock changed. It has no numbers and only asks for a Stock Reading.
_Avoid_: bell (that is the one in the admin), stock event, push

**Reservation**:
A hold placed on Online Allocation while a Cart progresses toward becoming an Order. It begins when the payment opens, and lasts 15 minutes or until the Order has one of its own.
_Avoid_: claim, lock

**Shortage**:
An Order that needs more pieces than the shop has. An Operator finds the pieces, or cancels the Order.
_Avoid_: oversell, backorder, conflict

### Brand and presentation

Four words that all sound like "how it looks" and mean four separate things.

**Supplier Brand**:
A manufacturer whose goods the shop resells — Khadi, Organic India, Dr. Hauschka. A Shopper filters by it, so it is a facet, not decoration. Never shortened to "brand" on its own: that word alone means the shop's own identity. The list of them is in Odoo.
_Avoid_: brand, vendor, maker, marca

**Maker**:
The company that answers for the Products of a Supplier Brand by law, with the postal address and the contact on the label. Its name can differ from the Supplier Brand. When it is outside the European Union, the label also names a **Responsible Person** inside it.
_Avoid_: manufacturer, supplier, importer

**Surface**:
One of the three places the shop's brand appears: the Storefront, email, or the Invoice. A Surface is a destination for design, never a colour or a background. The Operator admin is not one.
_Avoid_: platform, channel, target, medium

**Product Ground**:
The single imposed background behind every product image, with one aspect and one padding. It exists because Supplier Brands ship photography the shop did not shoot and cannot control. Called a ground, not a surface, because Surface is taken.
_Avoid_: product surface, tile, backdrop, thumbnail background

**Botanical**:
The line drawing of one plant, at the stroke weight of the logo's mark. The shop's own artwork, one per essential oil. Not photography, and not an icon.
_Avoid_: illustration, icon, graphic, artwork

**Signature Artifact**:
The one custom focal object that could not be pasted into another shop. Decided before layout, not after. For MZE it is the Botanical set.
_Avoid_: hero image, key visual, brand asset

### Configuration

Three systems in this repository use "environment" for three different things, which is why this section exists.

**Schema**:
A committed `.env.schema` file. It declares each variable once, with its type, whether it is required, and whether it is sensitive. It is the contract, the documentation, and the template at the same time — the repository ships no `.env.example` or `.env.template`.
_Avoid_: env file, template, example, config

**Fragment**:
The root Schema, holding the values more than one consumer needs — the PostgreSQL parts, the composed connection strings, Redis. Consumers pull it in with `@import(../../)`. It starts no process of its own.
_Avoid_: base config, shared env, common

**Contract**:
A consumer's own Schema, beside the code that reads it. There is one for each directory that starts a process. A Contract imports the Fragment and adds what only it needs.
_Avoid_: app config, local env

**Stage**:
Which set of values is in play — `development`, `test`, `build`, or `production`. Held in `APP_ENV`, which is the only switch this repository owns. `NODE_ENV` is not a Stage: node, Vite and Medusa each define that name for themselves.
_Avoid_: environment (ambiguous — see below), mode, NODE_ENV

**Discovered Value**:
A value `mze` learns at run time from Compose and injects into the processes it starts, such as the PostgreSQL port for this worktree. Declared in the Fragment as required with no default, so a missing injection stops the process instead of reaching a different database.
_Avoid_: runtime env, injected config, dynamic value

**Environment** is deliberately not defined here, because three owners already use it and none of them will yield: `tooling/mze` exports an `Environment` interface meaning a record of Discovered Values, varlock means the `APP_ENV` Stage, and Effect means its own service context. Say which one, or use the terms above.

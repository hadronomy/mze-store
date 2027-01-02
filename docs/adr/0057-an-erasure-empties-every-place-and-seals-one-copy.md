# An Erasure empties every place, and seals one copy for a judge

[ADR-0015](./0015-erasure-is-scrub-and-retain.md) decided what an Erasure is: the Account goes, the
Customer stays as a Tombstone, and the Orders stay. This record decides how, and what the law keeps.

## The problem

One person who buys once is in twelve tables of Medusa: the Customer, the Cart, the Order, the
Parcel, an address for each of them, each email, and the history of each correction. Services of
Medusa hide some of these rows, and have no way to empty others. A list of tables in the head of a
developer goes wrong with the next version.

Spanish law then asks for two things that look like opposites. The person must go, and the shop must
still have the data for a judge, where nobody can look at it
([LOPDGDD, article 32](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673)).

## Places

A place is a value with three functions: `find` says what it has about a person, `tell` says it in
words for that person, and `empty` forgets it. `src/erasure/places` has seven, and everything else is made from that list:

| What                                 | Uses         |
| ------------------------------------ | ------------ |
| The Erasure                          | each `empty` |
| The proof that nothing is left       | each `find`  |
| The Sealed Copy                      | each `find`  |
| The copy that a person can ask for   | each `tell`  |
| What the admin says before it starts | each `find`  |

A place reads and writes tables directly. It is the only part of the shop that does, because the
services do not reach everything.

A test buys with strange names, erases the person, and then searches **every text column of the
database**. A table that nobody thought of fails that test.

Odoo is not a place, because it gets only what an Invoice prints: a name, an address and a tax ID.
Medusa sends the emails and packs the Parcels, so Odoo never learns an email or a phone. The Invoice
keeps its three for as long as the law says.

A trace says where a person is: their Customers, Orders, Carts and email. One mailbox is one person,
so the guest and the Account with the same email go together. An Order of another Account stays with
that Account.

## The Sealed Copy

Before anything goes, Medusa writes what each place has into one file and closes it with
[age](https://age-encryption.org). Medusa has the key that closes, `SEALED_COPY_RECIPIENT`. The shop
keeps the key that opens, offline. So nobody can look, also not somebody who takes the database, and
the `age` command on any computer opens it for a judge.

It lives for five years after the last Order, which is how long somebody can claim (Civil Code,
article 1964), and then an hourly job destroys it. A person who never bought has nothing to claim,
so no copy exists.

## Time

| What                                | How long                                              |
| ----------------------------------- | ----------------------------------------------------- |
| The buyer in an Order               | 3 years after the last Parcel, as the legal guarantee |
| A Cart that never became an Order   | 30 days after the last change                         |
| A Sealed Copy                       | 5 years after the last Order                          |
| An Erasure Request without a person | For ever. It is the proof                             |

An Order on its way needs an address, and an Invoice needs an email. The Erasure waits for both. A
Parcel that left two weeks ago counts as arrived, because not every carrier says so.

An Erasure has no way back, so its steps have no compensation. Each can run again, and the request
keeps the trace until the end, because the Customer that leads to everything is empty by then.

## Considered options

- **The workflow of Medusa that removes a Customer.** It hides the row and erases nothing.
- **Move the data to a second table that the admin does not show.** Everybody with the database
  reads it, and the law says that nobody can.
- **A key for each person, and throw the key away.** A strong answer for an event log. Medusa reads
  its own tables in plain text, so each query would need a layer that Medusa does not have.
- **Empty the Orders at once without a copy.** Simple, and the shop then stands before a judge with
  empty hands.

## Consequences

- An empty Order still has its number, and the Invoice in Odoo has the same number and a name. Under
  the [draft guidelines on anonymisation](https://www.edpb.europa.eu/news/edpb-sheds-light-on-anonymisation-and-web-scraping-for-generative-ai-and-adopts-final-version_en)
  of July 2026 that Order is not anonymous until the Invoice goes too. The letter to the person says
  that the Invoices stay.
- Without the offline key every Sealed Copy is lost. The shop needs two of them, in two places.
- A backup still has everybody. After a restore the shop runs each Erasure Request since that backup
  again.
- Stripe keeps its payments under its own law. The Erasure only removes the payer that Stripe knows
  by name.
- A lawyer confirms the 3 and the 5 years before launch.

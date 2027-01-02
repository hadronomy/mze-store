# An account with a Carrier works before it is saved

Each Carrier gives the shop something else to sign in with. GLS gives one key, and Correos gives two
pairs, a contract, a customer and a labeller. An Operator types them once from an email, and a mistake
shows only when the first label fails, with a Parcel on the table and the van at the door.

## Decision

An account is a part of the declaration of a Carrier: named fields, each with a title and the format that
the company writes it in. The admin panel draws the form from it, and the server reads the same fields as
types, with the secrets as `Redacted`.

Every Carrier can `check` an account. It asks for something that changes nothing, such as the steps of a
Parcel that does not exist. Medusa saves an account only when the company has accepted it, so a saved
account always worked once. A refusal has the names of the fields that the company means. No answer is
another error, because it says nothing about the account.

Medusa asks each Carrier once a day. When one refuses, the page and the bell say since when.

The whole account is one text that `age` closes before it goes to the database. Medusa must open it again
to work, so this key is in the environment of the server, unlike the key of a Sealed Copy. A copy of the
database alone opens nothing. An API never gives a secret back. It says only when somebody saved it.

`CARRIERS=pretend` puts six pretend companies in place of the real ones, in the same process. The requests
and the answers still go through the real code.

## Considered options

- **The accounts in the environment**, as for Stripe. The shop changes a contract more often than a
  developer deploys, and the Operator has the email with the password.
- **Save first, test after.** Then the list has accounts that never worked, and each reader has to ask.
- **The Settings of a Medusa fulfillment provider.** Medusa gives those to a provider when it starts, from
  its configuration file.
- **A switch between test and real.** Only some Carriers have a test service, and the one of Correos
  Express shows a certificate that nobody signed.

## Consequences

- When a Carrier is away, nobody can save an account with it. The form keeps what the Operator typed.
- Who loses the key types the accounts again. Nothing else is lost.
- The code of a service of GLS is a pair, such as `96/18`. The pair of “Carga marítima” comes from two
  separate lists, and only the first label can prove it.
- No company documents where each of its services goes, so the page shows the name that the company uses.

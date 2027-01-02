# A Carrier is a declaration, and its work is a Layer

The shop sends with Correos and Correos Express, and wants SEUR, GLS, MRW and CTT Express too. They
all differ. Correos Express cannot cancel a label. The page of GLS needs the postal code. Some speak
REST and some SOAP. None that we looked at gives prices.

## Decision

Medusa talks to each Carrier directly, with the contract of the shop.

A Carrier is one value in `@mze-store/carriers`, made with `Carrier.make`. It says what the Carrier is:
its name, its numbers and its page. The value has no code that talks to anybody, so the admin panel
reads it too. The code that does the work comes as a Layer for that value, as Effect does with `Tool`
and `RpcGroup`.

The page is a text with names in it, such as `https://…/e/:number/:postalCode/es`. The compiler reads
the names. The same value writes a link for the Shopper and reads a link that an Operator pasted.

## Considered options

- **Sendcloud for all of them.** One connection and much less code. With own contracts it costs from
  28 € a month and 0.11 € for each label (January 2027), it sees the address of every Shopper, and we
  found nothing about sending from the Canary Islands.
- **A class for each Carrier, with a common base**, as karrio does. Each one then has every method, and
  a method that the Carrier lacks fails only when a person uses it.
- **A function that writes the link.** It cannot read one, and it takes any text as a number.
- **Path and query as two Schemas**, as in an `HttpApiEndpoint`. It can say more, and no Carrier on the
  list needs more than names in an address.

## Consequences

- Only the shop can prove a connection, because the keys belong to its contract. The tests run against
  a pretend Carrier.
- The Carriers that do not publish the shape of their numbers have a generous one. A number alone can
  then fit more than one Carrier, and the Operator chooses.
- The prices of a Shipping Option stay with the shop.

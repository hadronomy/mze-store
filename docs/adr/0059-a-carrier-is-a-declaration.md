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

A number is a `Format`: named parts from left to right, as the company prints it. Each part knows how
many texts it allows. When a number fits more than one Carrier, the one with the smallest format is the
likely one, by Bayes' rule. The Parcels that the shop sent before decide between equals.

## Considered options

- **Sendcloud for all of them.** One connection and much less code. With own contracts it costs from
  28 € a month and 0.11 € for each label (January 2027), it sees the address of every Shopper, and we
  found nothing about sending from the Canary Islands.
- **A class for each Carrier, with a common base**, as karrio does. Each one then has every method, and
  a method that the Carrier lacks fails only when a person uses it.
- **A function that writes the link.** It cannot read one, and it takes any text as a number.
- **Path and query as two Schemas**, as in an `HttpApiEndpoint`. It can say more, and no Carrier on the
  list needs more than names in an address.

- **A table of patterns with points**, as most open projects do. Each new line can change the order of
  the others, and nothing says why a pattern has 0.85 and not 0.8.
- **A service that detects the Carrier.** It sees every number of the shop, and it costs a call for
  something that the sticker says.

## Consequences

- Only the shop can prove a connection, because the keys belong to its contract. The tests run against
  a pretend Carrier.
- Correos publishes its format and its check letter, in “Anexo XI” of the API `preregister`. They fit all
  plausible numbers in its documents but one, `PQ11110732350400107012E`. For Correos Express we found the
  rule: the digit of GS1 fits all 16 examples in its documents. If a real number ever fails, the page says
  that one sign is wrong, the Operator can pack without a number, and this record is where to start.
- The formats of SEUR, GLS and CTT Express come from a few public examples, so each one also takes other
  numbers. Then the shop's habit decides, or the Operator.
- The prices of a Shipping Option stay with the shop.

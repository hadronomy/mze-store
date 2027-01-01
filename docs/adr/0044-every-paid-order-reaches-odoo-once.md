# Every paid Order reaches Odoo once

## The problem

ADR-0017 decides that Odoo gets each Order when it is paid, and that the push is a record
and not an event that can vanish. It does not say how. Three things go wrong between two
systems: the message gets lost, the answer gets lost, and the other side says no. Each of
them costs money here. A lost message is a paid Order without an Invoice, and a lost answer
is a second Invoice for the same Order.

## Decision

### Medusa looks at what is saved, and not at events

`followOrders` does three things, in this order:

1. It asks the database which paid Order, Parcel that left, cancellation, and refund has no
   Sync Record, and writes one for each.
2. It brings each record that is due to Odoo, the oldest first. What happened to an Order waits
   until Odoo has the Order.
3. It saves the answer.

An event of Medusa only says “now”. The clock says the same once each minute. So a lost event
costs a minute, and there is no second way through the code that only runs after a failure.
One run at a time works in the whole shop.

Medusa needs 80 ms for an Order, and Odoo 19 on one computer needs up to 0.7 s. The checkout does
not wait for either.

### Odoo does each thing once

The ID of the Order, Parcel, or refund is the name of the operation. Odoo keeps that name
with a fingerprint of the data, in the same transaction as the sale and the Invoice.

- The same name with the same data gives the same answer again, and makes nothing.
- The same name with other data is refused.

Medusa writes the request once and keeps it until Odoo answers, so each try says the same.
The request names the Shopper. After the answer nobody needs it, and Medusa deletes it.

### The Shopper gets each Invoice

When Odoo accepts an Order or a refund, Medusa reads the Invoice or the credit note, draws it,
and sends it by email. The Sync Record says when that worked. One that fails tries again like an
operation does, and each try reads the address that the Order has then. So an Operator who
corrects a wrong address needs to do nothing more.

Here two are better than none. If Medusa stops in the middle of a try, it sends the email
again. The document has the same number, so a second copy does no harm.

### No is not the same as no answer

| What happened                                                             | Then                                                    |
| ------------------------------------------------------------------------- | ------------------------------------------------------- |
| Odoo is away, slow, or broken                                             | Medusa tries again after 1 to 5 minutes, without an end |
| Odoo refuses: an unknown Variant, a tax or a total that differs by a cent | The record waits for an Operator, and says why          |
| Somebody cancels an Order that Odoo refused                               | Nothing goes to Odoo, because it saved nothing          |

Medusa does not repair a refusal by itself. A tax that differs is a wrong setting, and a
program that rounds it away makes wrong Invoices in silence.

### The cents agree

A price in Medusa has no tax inside and many decimals. Medusa rounds only the total. An Invoice
shows a rounded amount on each line. Medusa therefore gives the missing cents to the lines
that lost most of one, and sends each line with the tax inside. Odoo takes these amounts as
they are. The Invoice is exactly what the Shopper paid.

### The tax ID is optional

A Shopper who wants a _factura completa_ gives a tax ID, for a person or a company. Medusa has
no field for it, so it is `tax_id` in the metadata of the billing address. The checkout checks
the control letter before the payment, because a wrong one stops the Invoice after it. Without a
tax ID, Odoo makes a _factura simplificada_.

### A sold piece counts once

Odoo takes the pieces of an Order out of its free stock as soon as it has the Order. Medusa has
them in a Reservation at the same time. To subtract both hides a piece from the next
Shopper, and to subtract neither sells it twice.

Each Stock Reading says which web Orders its numbers leave out. Medusa asks for the ones that it
does not know of, and then marks their Sync Records as counted:

- Until then, all the pieces of the Order come off, also when its Parcel left already.
- After that, nothing comes off, because Odoo did it.

The numbers and the list come from one snapshot of the database of Odoo. Medusa writes
the numbers first and the mark second. When it stops in between, one piece is too few for
sale until the next minute, and never one too many.

## Considered options

- **Send from the workflow of the Order.** It is quick to write, and a restart at the wrong
  moment loses a paid Order. It also needs a second way to find the lost ones.
- **An outbox table in the transaction of the payment.** That is the textbook answer. Medusa does not
  let us write in that transaction, and its own tables already say all that an outbox would.
- **Odoo asks Medusa for new Orders.** One direction less, and then Odoo needs a key for all
  the Shoppers.
- **Count the web Orders by time.** “Odoo has every Order from before its reading” is wrong as
  soon as one of them waits or is refused.

## Consequences

- An Order that Odoo refused keeps its pieces until somebody corrects it or cancels it.
- A change to an Order after Odoo has it does not reach Odoo. Medusa offers that under **Edit
  Order**, and the shop must use a refund and a new Order.
- A Shopper who gets their money back can still have the pieces. Odoo learns of pieces that come
  back when somebody counts them in, until returns have a step of their own.
- An Order that costs nothing has no payment, and does not go to Odoo.
- An upgrade of Medusa that changes its Order, payment, or fulfillment tables breaks the query
  that finds the news. The tests of the Orders fail then.

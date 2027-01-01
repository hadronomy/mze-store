# The web sells the stock of this second

## The problem

ADR-0009 decides who owns the stock: Odoo does, and the web sells an Online
Allocation. It does not say how fast a sale at the till must reach the web. The
shop has one shelf and two doors. Without an answer, a Shopper pays for a piece that
somebody carried out of the shop a minute before, or two Shoppers pay for the same
last piece.

## Decision

### A Stock Signal, then a Stock Reading

After each saved change of stock, Odoo sends a Stock Signal to `POST /hooks/odoo`. It
says only “something changed”. Medusa then reads the stock of **all** Variants in one
request and writes what differs. It also does that once each minute.

- **The signal has no numbers.** Two signals can arrive in the wrong order, and one can
  get lost. A reading is always the whole truth, so neither matters.
- **The till never waits.** Odoo sends the signal in the background, after its
  transaction. When Medusa is away, the sale goes on.
- **Many signals are few readings.** One reading runs and one waits. Ten sales in a
  second cost two readings at most.
- **One reading at a time in the whole shop**, or an old one that ends late could put back
  a piece that is gone.

A database query finds the differences. It joins our own tables with three tables of
Medusa, because to load some ten thousand records through four modules takes seconds.
Measured on one computer, from a real sale at the till of Odoo 19 to the new number in the
shop: 30 to 85 ms with 500 Variants. With 20,000 Variants, Odoo needs 50 ms for its answer
and Medusa 120 ms to compare it. The first reading of 20,000 Variants writes them all and
takes 7 seconds, once.

### The arithmetic

```
Online Allocation = max(free in Odoo − keep-back, 0)
stock in Medusa   = max(Online Allocation, promised)
for sale          = stock in Medusa − promised
```

- **The keep-back is one number for all Variants**, and it starts with 1. Somebody can carry
  the last piece to the till right now, and no system knows that. An Operator changes it
  in **Settings > Odoo**.
- **Promised** is every piece in a Reservation. The stock never goes below it. When the till
  sells a promised piece, the Shopper still gets their Order and nobody else can buy
  the Variant.
- **A Variant that Odoo does not count is not for sale**, because nobody knows if it is there.

Medusa refuses a stock number that an Operator types, and a Variant that it must not
count. The next reading would write over the first, and the second would sell without an
end.

### A Reservation begins when the payment opens

Medusa reserves at the end, after the Shopper paid. Our Reservation begins one step
earlier and lasts 15 minutes. The next Shopper learns that a piece is gone before they pay.

It ends when the Cart becomes an Order, when the Shopper changes the Cart, or when the time
is over. In the last two, Medusa first cancels the payment at Stripe. When Stripe says that
it is paid already, the pieces stay. So nobody can pay for a piece that the shop does not
keep for them.

Medusa makes its own Reservation for an Order, some steps after it checks the stock. Ours
must go before that, and the last piece would be free in between. Therefore a Cart that
becomes an Order blocks its shelves for every other Cart during these steps. It opens them
in the hook `beforePaymentAuthorization`. Medusa has that hook, but leaves it out of its
types and documents. The public hook `orderCreated` comes after the call to Stripe, and the
shelves would stay blocked for all that time. Without the hook, Medusa does not start, so an
upgrade cannot lose it in silence.

### Odoo is silent

For 15 minutes the shop sells on with what it knows. After that, every Variant with 3 pieces
or fewer leaves the sale until Odoo answers. Plenty stays for sale: the till does not sell
20 pieces in that time.

### A Shortage

An Order can still need a piece that is gone: the till sold it in the same second, or
somebody broke it. After each reading, Medusa compares the Reservations of all Orders
with what Odoo has, the oldest Order first. The bell and an email tell every Operator at
once: “Order 482913 needs 1 Rose water, and the shop has 0”. The piece that stays for the
till counts as one that the shop has.

## Considered options

- **Ask Odoo on each page, or on each payment.** It is exact, and the web is then closed when
  Odoo is. ADR-0009 already refused it.
- **Numbers inside the signal.** One request less. It needs an order of messages, a repeat
  of the lost ones, and a full reading anyway to repair the rest.
- **Only the reading of each minute.** A piece that is gone is for sale for one minute. On a
  Saturday that is not rare.
- **Reserve when a piece goes into the Cart.** Most Carts never become an Order, and each
  would take a piece away from people who buy.
- **Reserve in Odoo.** A payment would then need Odoo, and the rule is that checkout never
  touches it.

## Consequences

- **Odoo does not know yet what the web sold.** It learns that with the Orders
  ([#139](https://github.com/hadronomy/mze-store/issues/139)). Until then, the next
  reading brings back the pieces of a Parcel that left, and the till does not see that a
  piece is promised. The shop must not open before that.
- With #139, Odoo will subtract the pieces of an Order from its free stock. Medusa must then
  stop to count the same pieces as promised, or it counts them twice.
- In Odoo, **Point of Sale > Update quantities in stock** must be **In real time**. With the
  other value, Odoo writes the sales of a day when the till closes.
- A deployment needs `ODOO_SIGNAL_SECRET` in Medusa. Odoo needs the same value in
  `MZE_MEDUSA_SIGNAL_SECRET`, and the address in `MZE_MEDUSA_SIGNAL_URL`. Without them the
  stock comes each minute, and the page says so.
- An upgrade of Medusa that changes its inventory tables breaks the query. The tests of the
  stock fail then.
- A Shopper who needs more than 15 minutes must open the payment again.

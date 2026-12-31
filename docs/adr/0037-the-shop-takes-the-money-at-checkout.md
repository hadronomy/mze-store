# The shop takes the money at checkout

## The problem

Stripe can hold the money at checkout and take it when the parcel leaves, or take
it at once. Medusa holds it unless we say otherwise. Bizum, which most Shoppers in
Spain have on their phone, cannot hold money at all.

A payment also outlives the browser. A Shopper confirms in the Bizum app, puts the
phone away, and never comes back to the page that would make the Order.

## Decision

The Stripe provider captures automatically, and the Stripe Dashboard decides which
methods a Shopper sees.

Two things can make the Order, and both run the same Medusa workflow:

- the browser, which completes the Cart after the payment;
- the Stripe webhook at `/hooks/payment/stripe_stripe`, five seconds later.

The first one wins. The other finds the Order and makes nothing.

A Cart that nobody could send cannot start a payment. When a Shopper changes the
Cart after they paid, the webhook finds that it is not ready any more, makes no
Order, and gives the money back.

`STRIPE_WEBHOOK_SECRET` is required outside development. Without it, a Shopper who
closes the browser pays and gets nothing.

## Considered options

- **Hold the money until the parcel leaves.** It avoids a refund when a Product
  turns out to be missing. It also excludes Bizum, and a card hold ends after seven
  days.
- **Hold cards, and capture Bizum.** Two rules for the same Order. An Operator must
  then know how each Shopper paid.

## Consequences

- A cancelled Order needs a refund, and Stripe keeps its fee.
- The Stripe account needs an endpoint for `payment_intent.succeeded`.
- Emulate knows no refunds and no `amount_received`. The payment tests add both, so
  one payment in Stripe test mode must confirm them before the launch.

# Development keeps payments and emails on the computer

`mze dev` starts a local Stripe, a local Resend and a local Google for each service that
has no key of the developer. `mze buy` then places a paid sample Order, and its email appears
in an inbox in the browser. Nobody needs an account to see a purchase from the Cart
to the Order Confirmation.

All stand-ins are [Emulate](https://emulate.dev), which the payment and email tests
already use. They run inside `mze dev`, stop with it, and forget everything.

A key that you save with `mze env set` wins over its stand-in. A Stripe test key is
the way to see what a stand-in cannot show.

Each application gets the address of its stand-ins from `mze dev` alone:

- Resend reads `RESEND_BASE_URL` by itself. Emulate drops the attachments of an email, so
  [`stand-ins/resend.mjs`](../../tooling/mze/stand-ins/resend.mjs) writes the drawings into
  the HTML first. Without it, the inbox shows a broken picture for each one.
- The Stripe provider of Medusa has no option for another host. Node loads
  [`stand-ins/stripe.mjs`](../../tooling/mze/stand-ins/stripe.mjs) before Medusa, and
  that file sends the requests for `api.stripe.com` to the stand-in. The application
  code does not know about it, so no setting can turn it on in a deployment.
- Google publishes the addresses of its sign-in in one document. Node loads
  [`stand-ins/google.mjs`](../../tooling/mze/stand-ins/google.mjs) before the Storefront, and
  that file gives it the document of the stand-in. Three people wait there, one for each
  answer of [ADR-0053](./0053-a-provider-opens-only-the-mailboxes-it-runs.md).

## What we did not choose

- **A log line for each email.** It proves that an email was sent, but nobody sees
  how it looks. A plain `medusa develop` without a key still does this.
- **Payments off without a key.** Most of the checkout then never runs on a new
  computer.
- **Our own Stripe provider with a host option.** We would own payment code to serve
  a development case.

## Consequences

- The ports 4242, 4243 and 4244 are fixed, so one `mze dev` with stand-ins runs at a time.
  Portless already allows only one Medusa.
- `mze dev storefront` starts no stand-in, because many worktrees can each run a
  Storefront. It writes the code of a sign-in in the log.
- `mze buy` pays on the server. The card form of Stripe.js talks to the real Stripe
  from the browser, so the Storefront needs a test key for that form.
- The local Stripe sends no webhook that Medusa can read, and knows no refunds.
- The local inbox cannot show a picture that travels inside an email, so the mark
  is missing there.
- Medusa sends the email, so `mze buy` needs a running `mze dev`.

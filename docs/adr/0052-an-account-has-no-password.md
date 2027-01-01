# An Account has no password

A Shopper types an email address, gets a Sign-in Code of six digits, and types it. The same step
opens an Account and makes a new one. There is no form for a new Account and no “forgot password”.

So **each Account has a proven email from its first second**. A Claim needs that proof
([ADR-0008](./0008-guest-checkout-with-verified-email-claim.md)), and no other state can exist.

## Why

Most people use a shop a few times a year. They forget the password, and the way back is an email
anyway. People also use one password in many places, so a leak in another shop opens this one.
NIST SP 800-63B-4 (2025) accepts a code by email only to prove a mailbox, and not as a way to
authenticate. That is enough for an Account that can show past Orders. A passkey is the strong
way in, and comes on top of the code.

## The limits

Six digits are weak without limits, so there are three:

- A code lives for five minutes, and ends after three wrong tries. PostgreSQL holds a hash of it.
- One mailbox gets five codes an hour. That leaves 15 guesses an hour for one in a million, from
  any number of computers.
- One computer can do three requests a minute.

The counters are in Redis, so all servers share them. A key holds a hash of the mailbox, and no
address that a person can read. Without Redis nobody can sign in, and a guest can still buy.

The gateway must write the address of the Shopper in `CLIENT_ADDRESS_HEADER`, and replace what a
client sent there. With a wrong name, all Shoppers share one counter.

## The email

Better Auth runs in the Storefront, so the Storefront sends the code itself
([ADR-0011](./0011-email-templates-are-not-shared.md)). The digits are the first thing in the
subject, so a notification on a phone shows them. `mze dev` shows the email in the local inbox.
Without an inbox, the log of the Storefront has the code.

## Considered options

- **A link in the email.** It opens in the browser of the mail app, so the person is then signed in
  somewhere else. Some mail scanners also open each link, and use it up.
- **A password as a second way in.** The weakest way decides how safe an Account is.

## Consequences

- Somebody can use up the five codes of another mailbox, and that person then waits an hour. A
  passkey and the sign-in of another provider do not need a code.
- A person without access to their mailbox cannot get in. An Operator helps them.

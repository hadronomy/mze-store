# Guest checkout, with Claims gated on verified email

Shoppers buy without an Account. After purchase they are offered one, and creating it attaches their past Guest Orders — a Claim.

A Claim is part of Provisioning, and runs at each Token Exchange rather than as a post-purchase prompt. See ADR-0014.

Mandatory account creation is among the largest measured causes of checkout abandonment, which a store starting small cannot afford. Post-purchase Claim recovers the retention benefit without gating the sale.

## The rule that makes it safe

**A Claim requires a verified email.** Linking on email match alone means anyone who signs up with a stranger's address inherits their order history, shipping addresses, and purchase record. That is account takeover through the front door, and it is the default behaviour if nobody thinks about it. Mailbox control is the proof of entitlement; better-auth's `emailVerified` is the gate.

Two paths could reopen it, and both are closed deliberately:

- **A Shopper redirecting their own Account.** better-auth's `user.changeEmail` with `sendChangeEmailConfirmation` sends approval to the _current_ address, so an address cannot be moved silently.
- **An Operator editing an email in admin.** An Operator, or anyone with a stolen admin session, could point an Account at a stranger's address and inherit their history. So an Operator can only ask for the change: the new mailbox confirms it, and the old one has three days to stop it ([ADR-0056](./0056-an-operator-helps-an-account-and-never-enters-it.md)).

## Consequences

This pulls transactional email from "later" into required scope — the Claim flow cannot ship safely without a real sender behind better-auth's verification email. Medusa needs one anyway for order confirmations, so it is one dependency rather than two, but it is no longer deferrable.

Every Order therefore has a Customer, but not every Customer has an Account. Code that assumes an authenticated Shopper anywhere in the buying path is wrong.

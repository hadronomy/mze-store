# An Account asks again before it changes

A session lives for 30 days, so a browser can stay open long after its person went away. What
changes who can enter needs more than that session:

| What a person does             | What they must show                                   |
| ------------------------------ | ----------------------------------------------------- |
| Add a passkey, see the devices | They entered in the last hour                         |
| Move to another email          | A code from the mailbox of now, then one from the new |
| Join a provider                | The same email, or a code. See ADR-0053               |

A new email must be proven, so an Account never has an email that nobody proved. The Customer
follows at the next Token Exchange ([ADR-0014](./0014-provisioning-and-claim-are-one-act.md)).

## The email about a new device

When an Account opens in a browser for the first time, its person gets an email with the name of
the browser and the hour. The browser keeps a signed list of the Accounts that it opened, so
nobody can write themselves into it.

An entry with a code sends no such email. The email with the code already said it, to the same
mailbox.

## Considered options

- **Compare the address on the internet or the country.** A phone changes both many times a day,
  and then people learn to ignore the email.
- **A link in the email that closes the session.** It needs the page of the Account, which does not
  exist. Until then the person answers the email, and an Operator helps.

## Consequences

- A person who lost their mailbox cannot move the Account alone. An Operator helps them
  ([ADR-0056](./0056-an-operator-helps-an-account-and-never-enters-it.md)).
- To close an Account also means to erase the Customer, so it comes with the erasure of a Shopper
  ([ADR-0015](./0015-erasure-is-scrub-and-retain.md)).

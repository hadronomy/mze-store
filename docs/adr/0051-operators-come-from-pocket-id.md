# The Operators come from Pocket ID

## The problem

Medusa keeps its own list of Operators, each with a password. The shop has that list already:
Pocket ID knows who works here, who is in Tienda, Gestión or Administradores, and each person
has a passkey. Two lists disagree on the day when somebody leaves, and that is the day when
it matters.

## Decision

**Pocket ID owns the Operators. It sends them to Medusa with SCIM, and they sign in with
OpenID Connect.**

- **SCIM brings the people and the groups** to `/scim/v2`. Pocket ID sends a change after
  five minutes at most, compares everything each hour, and sends again what is different. So
  each request can run twice, and no step undoes its work.
- **The sign-in makes nobody.** A person whom SCIM did not bring stays outside, also with a
  valid passkey. Medusa can make a User for an unknown person, and that is switched off.
- **The guard reads the person on each request.** A session of Medusa lives for hours. When
  Pocket ID says that a person left, their next click is refused.
- **A person who leaves keeps their record, closed.** The Activity still knows their name. If
  they return, they are the same User, without the Loans and the groups from before.
- **The passkey again.** An Ability such as “Cancel, or give money back” needs a proof of the
  last minutes. The admin opens Pocket ID in a small window with `prompt=login`, and accepts
  only the same person and a new `auth_time`. The proof belongs to one person in one browser.

**A password is the way in when Pocket ID is down.** `OPERATOR_PASSWORD_SIGN_IN` is false in
production. To use it: set it to true, start Medusa again, and make a local Operator with
`medusa user` in the container. That needs the server itself, so it is no weaker than the server.
Back at false, each session that a password opened ends at the next request.

This replaces the part of ADR-0003 that keeps the Operators on `emailpass`.

## Two things that are easy to get wrong

A User without a record of Pocket ID is a local Operator, and can do everything. Only a
session that a password opened can be one. Without that rule, a hole in the records of SCIM
would make a person with few rights an owner.

SCIM answers only to a request without `X-Forwarded-For`. The public gateway writes that
header on everything from outside, and Pocket ID is in the same cluster. So a stolen token is
not enough.

## Considered options

- **The OpenID Connect module of Medusa.** It needs a commercial licence.
- **Groups from the token of the sign-in, without SCIM.** It is less code. But the groups are
  then as old as the session, and a person who left is known only when they try to sign in.
- **One network rule in place of the token.** A wrong rule is silent. The token stays, and
  the rule in the cluster comes on top of it.

## Consequences

- Medusa needs `POCKET_ID_URL`, `POCKET_ID_CLIENT_ID`, `POCKET_ID_CLIENT_SECRET` and
  `POCKET_ID_SCIM_TOKEN` in production.
- Pocket ID refuses to send SCIM to a private address. `OUTBOUND_ALLOWED_HOSTS_SCIM` must
  name the address of Medusa in the cluster.
- The admin has no invitations and no “Remove user” for these people. It says where to go.
- The state of a sign-in that is half done lives in Redis, so any server can finish it.

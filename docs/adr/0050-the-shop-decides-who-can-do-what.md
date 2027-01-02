# The shop decides who can do what

> **How an Ability names its addresses is superseded by
> [ADR-0062](./0062-every-address-has-one-owner.md).** The rest of this decision stays.

## The problem

Medusa has one kind of Operator, and that Operator can do everything. The person at the till
can give money back, change a tax and make an API key. Medusa sells roles as an enterprise
module with a licence, and a shop with a few Operators does not need what else is in it.

## Decision

**The shop has its own small system: Abilities, Operator Groups and an Access Policy.**

- **The code declares the Abilities.** An Ability has a name in the words of the shop, the
  addresses of the admin API that it opens, the private data that its pages show, and the
  Abilities that it needs.
- **Pocket ID owns the people and their groups.** The Access Policy says what each group can
  do, and an Operator changes it on the Access page.
- **An address that no Ability opens is closed**, except for the owners of the shop. A test
  reads every address of Medusa and of this repository, so an upgrade cannot open a new one
  without a decision.
- **A request can also ask for data by name**, and Medusa then follows links from one record
  to another. An entity that is private, such as a Customer, needs an Ability that shows it.
- **A role is always complete.** It holds everything that its members need, in one fixed
  order. So two equal roles are equal lists, and the difference of two policies is a
  difference of two sets.
- **A version of the Access Policy never changes.** A save makes the next one. To undo is to
  put an older version back, and the log can always say what was true on a day.
- **A decision is a proof.** `Granted<"orders.refund">` comes only from the check, and the
  functions that do sensitive things take it as an argument.

Three rules hold for each policy. Administradores can do everything. Nobody can give an
Ability that they do not have. The Ability to change the Access Policy cannot be lent,
because one minute of it is enough to keep it.

## Considered options

- **The enterprise module of Medusa.** It needs a commercial licence. This system does not use
  its packages, its module name or its feature flag.
- **Cedar or OpenFGA.** They are for many services and for rights on single records. Here the
  question is “can this group do this?”, and a set answers it. Two of their ideas stay: what
  is not allowed is refused, and the order of the rules changes nothing.
- **A generated table from the addresses of Medusa to its own resources.** It has about 460
  rows that nobody reads. The Abilities name the addresses with patterns, and a person can
  review them.

## Consequences

- A new page or route of ours needs an Ability, or only Administradores can use it. The test
  says so.
- The Abilities know the addresses of Medusa. An upgrade that moves one fails the test.
- The menu of the admin follows the same Abilities, and a control that a person cannot use
  stays in view and does nothing. Medusa has no place to close a page without its enterprise
  module, so a widget in the top bar hides the links with a style. The server decides, and
  the menu is only a help.
- A request that needs the passkey again waits in the browser until the Operator used it,
  also when a page of Medusa sent it. The widget does this around `fetch`, because those
  pages have no place to ask.

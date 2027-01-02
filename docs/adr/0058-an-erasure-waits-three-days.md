# An Erasure waits three days, and a letter can stop it

An Erasure has no way back. Somebody with a stolen phone, or an Operator on the wrong page, could
start one. So nothing goes for three days, and the person hears of it at once.

## Who can ask

| Who                       | How they show who they are                                          |
| ------------------------- | ------------------------------------------------------------------- |
| A Shopper with an Account | They are in. The Storefront asks again before it sends the request  |
| A guest                   | They enter with a Sign-in Code, and the Claim brings their Orders   |
| An Operator, for somebody | The Ability to erase a person, and a sign-in of the last 15 minutes |

One mailbox is one person, so two requests for one person are one.

## What happens

1. Medusa writes the Erasure Request, and sends a letter: what goes, what stays and for how long, and
   which Orders end first. If the letter cannot leave, there is no request.
2. The letter has one button. It leads to `/tus-datos/<secret>`, a page that Medusa draws without any
   script. A second press there stops the request. To open the page does nothing, because the scanners
   of mail services open every link.
3. After three days, and when no Order needs its buyer any more, the hourly job does it
   ([ADR-0057](./0057-an-erasure-empties-every-place-and-seals-one-copy.md)).
4. A last letter says that it is done. Medusa forgets that letter too.

Whoever stops a request, the person gets a letter that everything stays.

The database has only a hash of the secret, so a copy of the database stops nothing.

## Considered options

- **Erase at once.** Shopify did this with a hold of 180 days and now waits five. Without any wait,
  one wrong press is for ever.
- **Thirty days, as long as the law gives.** The person asked to go, and a month is long to stay.
- **A page of the Storefront.** It would need its own road to commerce for one button, and a letter
  must work also on the day that the Storefront does not.

## Consequences

- The law gives one month for an answer. An Order that Odoo refuses can hold a request for longer, so
  the list of Erasures shows the last day of each.
- If the last letter cannot leave, Medusa does not keep the address to try again. The first letter
  said the day.
- Medusa needs an address that the public reaches, for the page. Stripe needs the same one.

# An Operator helps an Account, and never enters it

A Shopper loses a phone, or a mailbox, and comes to the shop. Medusa knows the Customer, and the
Account service knows how the person enters. An Operator needs both on one page, so Medusa asks the
Account service through a small interface of its own.

## What an Operator can do

| In the admin                           | In the Account service                                       |
| -------------------------------------- | ------------------------------------------------------------ |
| See the ways in and the devices        | Names of browsers and days. No address, no token             |
| Close one device, or all               | Its session ends at once                                     |
| Take away a provider or a passkey      | The Sign-in Code always stays, so the person can still enter |
| Ask to move the Account to a new email | The move below                                               |

No Operator can enter as a Shopper, and no Operator can set an email alone.

## A move takes three days

The mailbox is the key of an Account, so whoever talks an Operator into a new email gets the
Account. An Operator can only judge a face or a voice. So both mailboxes have a say:

1. The new mailbox confirms with a button behind a link.
2. The mailbox of before gets a letter with a button that stops the move. It has three days.
3. Then the Account has the new email. Every device closes, and the providers go, because they came
   with the old mailbox. A passkey stays: it can be all that the person has left.

Without a confirmation the move ends after seven days. The person can buy as a guest meanwhile, and
the [Claim](./0014-provisioning-and-claim-are-one-act.md) brings those Orders to the Account later.

Nobody can open a new Account on an email that waits. Else the move could never end.

A link decides nothing when it opens, because the scanners of mail services open every link.

## How the two services talk

Each request carries a token that lives for one minute, signed with `ACCOUNT_SERVICE_KEY`. Both
services have the same key. Medusa decides who may ask, with its own Abilities
([ADR-0050](./0050-the-shop-decides-who-can-do-what.md)), and keeps who did what. The Account service
only checks that commerce asks.

Medusa also has the clock: an hourly job asks the Account service to finish the moves that are due.

## Considered options

- **The admin plugin of Better Auth.** It brings roles, bans and the power to enter as somebody
  else, in a second list of Operators beside Pocket ID.
- **Medusa reads the tables of the Account service.** Two writers on one table, and a change of
  Better Auth would break the admin.
- **Change the email at once, and ask the new mailbox to confirm.** A good story at the counter would
  then be enough to take an Account.

## Consequences

- A token of commerce lives for up to 15 minutes, so a closed device can still see its Cart and
  Orders for that long.
- A person who still reads the old mailbox changes the email alone, in the shop on the web.
- If someone else has the old mailbox, that person can stop each move. The shop must then decide
  with more proof, and there is no button for it.

# An Order number is six random digits

Medusa numbers Orders 1, 2, 3. The first Shopper then sees that they are the first,
and anybody who buys twice can count the sales between.

An Order number is now a random number from 100000 to 999999. The email writes it as
416 429, because two groups of three are easy to read aloud and to type. The Medusa
admin writes #416429, and its search finds it.

There is one number, in one place: `display_id`, the column that Medusa already shows
in the admin, the emails and the Store API. The database draws it, as the default of
that column. The function looks for a free number before it answers.

## What we did not choose

- **`generateCustomDisplayId`, the option of the Order module.** It fills
  `custom_display_id`, and the admin still shows `display_id` in its titles and its
  list. An Operator and a Shopper would then read two numbers for one Order.
- **Letters and digits.** They hold more, but a person must spell them on the phone.
- **The year or the day in the number.** It tells how old an Order is, and one group
  of digits still counts the sales.

## Consequences

- A number does not say which Order came first. The admin sorts by date.
- The number is a name and not a secret. Six digits are easy to guess, so nothing may
  open an Order with only its number.
- There are 900 000 numbers. Go to seven digits long before they run out: the more
  are taken, the longer the search for a free one.
- An update of Medusa could set its own default again. A test buys two Orders and
  checks their numbers.

# The shop follows Odoo by itself

## The problem

A Catalog Import needed an Operator who pressed a button. A price that changed in
Odoo in the morning was wrong in the shop until somebody remembered it. A person
also looked at each result. An import that runs alone has nobody who looks, so it
must know when to stop, and whom to tell.

## Decision

Medusa checks Odoo every five minutes with a scheduled job. A check is a complete
Catalog Import (ADR-0036): it reads everything, compares, and writes the difference.

- **A check is never partial.** An import with no difference writes nothing and leaves
  no line in the log. A check that was lost costs nothing, because the next one sees the
  same difference.
- **A page of Odoo gets another try.** A timeout, a 429 or a 5xx can pass, so the bridge
  asks again after 2, 4, 8, 16 and 30 seconds. A refused key does not pass. That
  import ends at once.
- **More than 10 Published Products do not leave the shop alone.** They become Exit
  Proposals and stay for sale until an Operator agrees. The rest of the import goes on.
  A filter that somebody changed in Odoo must not empty the shop at night.
- **“Automatic” is one switch for the whole shop.** An Undo switches it off, because the
  next check would bring the same change again five minutes later.

### What we remember of the connection

`odoo_contact` has one row for each stretch of time in which nothing changed:
`answered`, `silent` (Odoo does not answer), `stuck` (the shop cannot use what it gets)
or `off`. A quiet day is one row and not 288, and the present state is the row with no
end. The page **Settings → Odoo** draws its graph of 24 hours from these rows and from
the log of imports.

### Who hears about it

The bell of the admin tells at once what an automatic import left for an Operator, or
that Odoo does not answer. An email goes to every Operator after one hour of silence. It
goes at the second failed check when the shop is stuck, because that does not pass alone.
Each alert has a key with the ID of its stretch, and Medusa sends a key once. One
problem is therefore one email, however many checks see it.

## Considered options

- **Read only what changed since the latest check**, with a cursor on `write_date`. It
  needs a second, complete comparison to find what the cursor missed: a clock that is
  behind, a deleted record, a price rule that changed no Product. The complete
  comparison alone is one mechanism, and it is fast enough for some thousand Products.
- **Odoo calls Medusa on each change.** Odoo then needs an address and a key of the shop,
  and a lost call is a wrong price until somebody sees it. It can come later to make the
  shop faster. It cannot replace the comparison.
- **Stop the complete import when many Products leave.** A correct price then waits
  because of a wrong filter.

## Consequences

- A change in Odoo is in the shop after five minutes at most, plus the import.
- The database permits one running import at a time, so more processes of Medusa do no
  harm.
- When the checks themselves stop, nothing can send an alert. The page then says “Medusa
  does not check Odoo”, and the monitoring of the server must do the rest.
- An approval and an Undo wait up to 20 seconds for a check that runs.
- Odoo answers one complete read every five minutes. When that is too much for it, change
  `MINUTES` in `src/odoo/schedule.ts`.

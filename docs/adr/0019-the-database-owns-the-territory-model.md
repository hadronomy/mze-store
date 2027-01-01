# The database owns the territory model, not the seed

ADR-0005 decides that Canarias is a Province. This decides who owns the rows that come out of it.

Every editable piece of the territory model exists twice: as a starting value in the Spanish Territory Declaration, and as rows an Operator edits in the Medusa admin. The admin has a page for each of them: Tax Regions with per-Province rates, Regions, tax overrides, and our own page for Service Zones and their prices (ADR-0041). Adding Ceuta and Melilla is a form, not a deploy. The shared Spanish country module defines accepted Province identities, not these editable rows.

**The database is authoritative. The constants only start a new one.**

**Since ADR-0045, Odoo owns the rates.** The first Catalog Import replaces the starting
rates with those of Odoo, and each later one keeps them equal. An Operator still owns
which Tax Regions and Service Zones exist. What follows about a rate that an Operator
edits is true for a shop that is not connected to Odoo.

## Why not the code

A rate changes by law, on a date no release schedule can predict. The gestor who confirms a rate talks to an Operator, not to a developer. No Shopper request reads the Spanish Territory Declaration. Only the code that creates a database with no model applies it.

The tempting alternative is a converging seed: one source of truth in version control, applied on every deploy, drift impossible by construction. It is the right answer for a Kubernetes manifest and the wrong one here. It reverts a lawful rate change at the next release, silently, and the Operator who made the change has no way to make it stick short of a pull request. A tax rate is not a deployment artifact.

## Consequences

- **The seed creates and never corrects.** It finds each piece by something stable — the Region by the country it carries, a Tax Region by its Province, a Service Zone by its name — and creates only what is absent. A second run does nothing.

- **A Service Zone is not reconciled either.** An earlier version added Provinces that a zone was missing, which broke this decision the moment the model started arriving on deploy: an Operator who stops shipping to a Province leaves a hole indistinguishable from one the seed never filled, and the next release would undo them. Telling the two apart needs a marker of intent that would exist only to serve the seed. So the seed creates a zone that is absent and never edits one that is there. A new regime's Provinces are added in the admin, under Settings → Shipping & checkout.

- **A shipping price follows the same rule.** The Declaration gives a zone its first Shipping Option. The seed adds one only to a zone that has none, because an Operator can rename an option and then its name identifies nothing. The declared prices contain the tax, as a Shopper reads them, and Medusa stores them without it.

- **The model arrives as a run-once migration script.** `medusa db:migrate` runs `src/migration-scripts/`, records each file by name in `script_migrations`, and never runs it again. This makes "creates, never corrects" structural rather than a property maintained by hand, and it costs a deployment no second application boot. A later change to the model is a new file beside the first, not an edit to it — the history is append-only, and nothing reaches back over an Operator.

- **The Declaration in `spain.ts` is the starting state, not the policy.** A gestor approves the rate that the admin shows. The Spanish country module has no rates or Service Zones.

- **The tests assert a freshly seeded database.** They say nothing about a live store, and cannot: the rates they check are the ones the seed wrote, and a live store's rates are the ones an Operator set.

- **A wrong rate is caught by a human, or not at all.** Comparing the database against the constants would fire on every lawful change and stay silent on `7` mistyped as `0.7`. There is no automated guard, deliberately, until there is a Shopper who can be overcharged. The gestor's approval in the admin is the control, and it is manual. An audit trail over the tax module's rate events is the intended first automated step, tracked separately.

## Related

- ADR-0005 — Canarias is a Province, not a Region. The model this one assigns ownership of.
- ADR-0006 — Redis from the first deploy. The migration-script runner takes its lock from the locking module registered there, which is what makes parallel deploys safe.

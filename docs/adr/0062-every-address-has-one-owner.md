# Every address has one owner

## The problem

An Ability named its addresses as texts with patterns: `POST /admin/products/*`. Three things went
wrong, and no test saw them.

- Two patterns could fit one request, and a rule about the order decided. `/admin/products/:id` won
  over `/admin/products/*`, so "Write texts, add pictures" also opened `POST /admin/products/batch`,
  which makes, deletes and publishes Products.
- A field was a word in a text. Medusa renamed `options` to `option_ids`, and the rule for `options`
  protected nothing.
- A plugin of Medusa adds addresses of its own, and the test did not look there.

A reader of the list could not see any of this either, because a pattern does not say what it takes.

## Decision

**The addresses are values, and the Abilities divide them.** A script reads the route files of Medusa,
of its plugins and of this shop, and writes `src/access/admin.gen.ts`, with the name of each address in
its type. An Ability opens sets of them:

```ts
const changeOrders = Ability.make("orders.change", {
  title: "Change an Order",
  did: "changed an Order",
  opens: [
    Route.writes(draftOrders, orderChanges, orderEdits, returns, claims, exchanges),
    orders.pick(["POST /:id", "POST /:id/archive", "POST /:id/complete"]),
    orders.under("/:id/transfer"),
  ],
  needs: [seeOrders],
});
```

`Access.make` takes the whole map. Each address goes to one Ability, to everybody, or to only the owners
of the shop. The compiler refuses an address with no owner or with two, and its message has the address.
So there is no order, and a pattern cannot win over another one.

**`reads` and `writes` also take what comes later.** When Medusa adds a write to a Return, who changes
Orders gets it, and the new line in the map shows that in the pull request. An address in a group that the
list takes only in parts has no owner, and the build stops.

**A field comes from the types of Medusa.** `sending("status")` narrows an address to the requests with
that field, and the shop takes the names from `AdminUpdateProduct`.

To find the address of a request is the work of the router of Effect, in its strict form. It must see a
path as Express does, or the guard asks about another address than the one that answers.

## Considered options

- **Short texts that the compiler reads**, such as `"orders: read"`. They are a small language, and a
  reader has to learn it. The editor cannot go to what they mean.
- **Each route file says its own Ability.** We own only 74 of the 480 files.
- **A new address always stops the build.** An upgrade of Medusa would then ask the same question for
  each line of a group where the answer is clear.

## Consequences

- After a new route, or an upgrade of Medusa, somebody runs `vp run --filter medusa map`. The type check
  fails while the map is old. `mze dev` writes it when it starts.
- The compiler proves that an address has one owner, and not that it is the right one. Tests name the few
  where a mistake is expensive.
- An address that is not in the map is only for the owners of the shop.
- This replaces the patterns and the address test of
  [ADR-0050](./0050-the-shop-decides-who-can-do-what.md). Its decision about who owns the people, the
  groups and the Access Policy stays.

# `@mze-store/access`

Decides what an Operator can do. It is pure: it does not know Medusa, Pocket ID or a
database, and the admin panel runs the same code as the server.

```ts
import { Ability, Access, Decision, Route } from "@mze-store/access";

const orders = Route.group("/admin/orders", ["GET /", "GET /:id", "POST /:id"]);
const payments = Route.group("/admin/payments", ["GET /", "POST /:id/refund"]);

const see = Ability.make("orders.see", {
  title: "See Orders",
  did: "looked at an Order",
  opens: [Route.reads(orders, payments)],
});
const refund = Ability.make("orders.refund", {
  title: "Give money back",
  did: "gave money back",
  opens: [payments.pick(["POST /:id/refund"])],
  needs: [see],
  proof: "15 minutes", // asks for the passkey again
});
const Shop = Access.make(
  { orders, payments },
  {
    everybody: [],
    areas: { Orders: [see, refund] },
    onlyOwners: [Route.writes(orders)],
    privateData: [],
  },
);

Shop.role(["orders.refund"]); // ["orders.see", "orders.refund"]
Shop.asks("POST /admin/payments/pay_1/refund"); // [refund]

const decision = Decision.decide(Shop, policy, marta, refund, Date.now());
```

## Addresses

A group is a set of addresses, and these take a part of it:

| Write                           | Takes                                                 |
| ------------------------------- | ----------------------------------------------------- |
| `Route.reads(a, b)`             | every `GET` of these sets                             |
| `Route.writes(a, b)`            | everything else of these sets                         |
| `orders.pick(["POST /:id"])`    | only these                                            |
| `orders.omit(["POST /:id"])`    | all but these                                         |
| `orders.under("/:id/transfer")` | a folder, with everything inside it                   |
| `some.sending("status")`        | the same addresses, when the request sends this field |

The type of a set has the name of each address. So `Access.make` can prove that every address
of the API has one owner. When it cannot, the last line of the error says why:

```txt
Mistake<"POST /admin/payments/:id/refund has no owner">
Mistake<"GET /admin/orders/:id has two owners">
Mistake<"Ordr is not a kind of private data">
```

## Decisions

A decision is `Granted`, `Refused` (with the groups that can) or `Stale` (use the passkey
again). Only `decide` can make a `Granted<"orders.refund">`, so a function that takes one
cannot run before the check.

The design is in [ADR-0050](../../docs/adr/0050-the-shop-decides-who-can-do-what.md) and
[ADR-0062](../../docs/adr/0062-every-address-has-one-owner.md).

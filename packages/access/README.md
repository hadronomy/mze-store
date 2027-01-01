# `@mze-store/access`

Decides what an Operator can do. It is pure: it does not know Medusa, Pocket ID or a
database, and the admin panel runs the same code as the server.

```ts
import { Ability, Access, Decision, Policy } from "@mze-store/access";

const see = Ability.make("orders.see", {
  title: "See Orders",
  did: "looked at an Order",
  opens: ["GET /admin/orders/*"],
});
const refund = Ability.make("orders.refund", {
  title: "Give money back",
  did: "gave money back",
  opens: ["POST /admin/payments/:id/refund"],
  needs: [see],
  proof: "15 minutes", // asks for the passkey again
});
const Shop = Access.make({ Orders: [see, refund] });

Shop.role(["orders.refund"]); // ["orders.see", "orders.refund"]
Shop.asks("POST", "/admin/payments/pay_1/refund"); // [refund]

const decision = Decision.decide(Shop, policy, marta, refund, Date.now());
```

A decision is `Granted`, `Refused` (with the groups that can) or `Stale` (use the passkey
again). Only `decide` can make a `Granted<"orders.refund">`, so a function that takes one
cannot run before the check.

The design is in [ADR-0050](../../docs/adr/0050-the-shop-decides-who-can-do-what.md).

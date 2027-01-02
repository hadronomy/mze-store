import * as Ability from "~/ability";
import * as Access from "~/access";
import * as Decision from "~/decision";
import * as Route from "~/route";

const orders = Route.group("/admin/orders", [
  "GET /",
  "GET /:id",
  "POST /:id",
  "POST /:id/transfer",
  "POST /:id/transfer/cancel",
]);
const payments = Route.group("/admin/payments", ["GET /", "POST /:id/refund"]);
const users = Route.group("/admin/users", ["GET /me", "POST /"]);
const api = { orders, payments, users };
const text = { title: "", did: "" };

const see = Ability.make("orders.see", {
  ...text,
  opens: [Route.reads(orders, payments)],
  shows: ["Order"],
});
const change = Ability.make("orders.change", { ...text, opens: [Route.writes(orders)] });
const refund = Ability.make("orders.refund", {
  ...text,
  opens: [payments.pick(["POST /:id/refund"])],
  needs: [see],
});
const rest = {
  everybody: [users.pick(["GET /me"])],
  onlyOwners: [users.omit(["GET /me"])],
  privateData: ["Order"],
} as const;
const Shop = Access.make(api, { ...rest, areas: { Orders: [see, change, refund] } });

declare const holder: Decision.Holder<Access.IdIn<typeof Shop>>;
declare const giveBack: (granted: Decision.Granted<typeof refund.id>) => void;

const decision = Decision.decide(Shop, {}, holder, refund, 0);
if (decision._tag === "Granted") {
  giveBack(decision);
}
// @ts-expect-error nobody looked at the decision
giveBack(decision);
// @ts-expect-error nobody can write a permission by hand
giveBack({ _tag: "Granted", ability: "orders.refund" });
const other = Decision.decide(Shop, {}, holder, see, 0);
if (other._tag === "Granted") {
  // @ts-expect-error to see an Order is not to give money back
  giveBack(other);
}
// @ts-expect-error no Ability has this name
Shop.get("orders.refnd");
// @ts-expect-error a name starts with its area
Ability.make("refund", { ...text, opens: [] });

// A set knows each of its addresses.
const moves: Route.Routes<
  "POST /admin/orders/:id/transfer" | "POST /admin/orders/:id/transfer/cancel"
> = orders.under("/:id/transfer");
const inFull: ReadonlyArray<"GET /admin/orders" | "GET /admin/orders/:id" | "GET /admin/payments"> =
  see.opens;
void [moves, inFull];
// @ts-expect-error the group has no such address
orders.pick(["POST /:id/transfr"]);
// @ts-expect-error the group has no such folder
orders.under("/:id/transfr");
// @ts-expect-error Medusa has no PATCH
Route.group("/admin/orders", ["PATCH /:id"]);

const again = Ability.make("orders.again", { ...text, opens: [orders.pick(["GET /:id"])] });
// @ts-expect-error GET /admin/orders/:id has two owners
Access.make(api, { ...rest, areas: { Orders: [see, change, refund], More: [again] } });
// @ts-expect-error POST /admin/users has two owners
Access.make(api, { ...rest, everybody: [users], areas: { Orders: [see, change, refund] } });
// @ts-expect-error POST /admin/payments/:id/refund has no owner
Access.make(api, { ...rest, areas: { Orders: [see, change] } });
const gossip = Ability.make("orders.gossip", { ...text, opens: [], shows: ["Ordr"] });
// @ts-expect-error Ordr is not a kind of private data
Access.make(api, { ...rest, areas: { Orders: [see, change, refund, gossip] } });
const more = { ...rest, privateData: ["Order", "Payment"] } as const;
// @ts-expect-error Payment is shown by nobody
Access.make(api, { ...more, areas: { Orders: [see, change, refund] } });

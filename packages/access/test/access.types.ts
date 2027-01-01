import * as Ability from "~/ability";
import * as Access from "~/access";
import * as Decision from "~/decision";

const see = Ability.make("orders.see", { title: "See", did: "saw", opens: [] });
const refund = Ability.make("orders.refund", {
  title: "Give money back",
  did: "gave money back",
  opens: ["POST /admin/payments/:id/refund"],
  needs: [see],
});
const Shop = Access.make({ Orders: [see, refund] });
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
// @ts-expect-error Medusa has no PATCH
Ability.make("orders.edit", { title: "", did: "", opens: ["PATCH /admin/orders/:id"] });
// @ts-expect-error a name starts with its area
Ability.make("refund", { title: "", did: "", opens: [] });

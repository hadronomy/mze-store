import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import * as Ability from "~/ability";
import * as Access from "~/access";
import * as Decision from "~/decision";
import * as Policy from "~/policy";
import * as Route from "~/route";

const text = { title: "It", did: "did it" };
const orders = Route.group("/admin/orders", [
  "GET /",
  "GET /:id",
  "GET /:id/changes",
  "POST /:id",
  "POST /:id/cancel",
  "POST /:id/fulfillments",
  "POST /:id/fulfillments/:fulfillment_id/shipments",
]);
const payments = Route.group("/admin/payments", ["GET /", "POST /:id/refund"]);
const products = Route.group("/admin/products", [
  "GET /",
  "GET /:id",
  "POST /:id",
  "POST /batch",
  "DELETE /:id",
]);
const users = Route.group("/admin/users", ["GET /me", "GET /:id", "POST /:id"]);
const api = { orders, payments, products, users };

const see = Ability.make("orders.see", {
  ...text,
  opens: [Route.reads(orders, payments)],
  shows: ["Order", "Customer"],
});
const pack = Ability.make("orders.pack", {
  ...text,
  opens: [orders.under("/:id/fulfillments")],
  needs: [see],
});
const change = Ability.make("orders.change", {
  ...text,
  opens: [orders.pick(["POST /:id", "POST /:id/cancel"])],
  needs: [see],
});
const refund = Ability.make("orders.refund", {
  ...text,
  title: "Give money back",
  opens: [Route.writes(payments)],
  needs: [change],
  proof: "15 minutes",
});
const look = Ability.make("products.see", { ...text, opens: [Route.reads(products)] });
const write = Ability.make("products.write", {
  ...text,
  opens: [products.pick(["POST /:id"])],
  needs: [look],
});
const publish = Ability.make("products.publish", {
  ...text,
  opens: [products.pick(["POST /:id"]).sending("status"), products.pick(["POST /batch"])],
  needs: [write],
});
const Shop = Access.make(api, {
  everybody: [users.pick(["GET /me"])],
  areas: { Orders: [see, pack, change, refund], Products: [look, write, publish] },
  onlyOwners: [users.omit(["GET /me"]), products.pick(["DELETE /:id"])],
  privateData: ["Order", "Customer"],
});
type Id = Access.IdIn<typeof Shop>;

const Ids = Schema.Array(Schema.Literals(Shop.ids));
const Id = Schema.Literals(Shop.ids);
const rules = { owners: "Administradores" };

const names = (abilities: ReadonlyArray<Ability.Ability>) => abilities.map(({ id }) => id);
const isPart = (one: ReadonlyArray<Id>, other: ReadonlyArray<Id>) =>
  one.every((id) => other.includes(id));

describe("a role", () => {
  it.prop("holds what it got, and changes nothing the second time", [Ids], ([ids]) => {
    const role = Shop.role(ids);
    expect(Shop.role(role)).toEqual(role);
    return isPart(ids, role);
  });

  it.prop("only grows when it gets more", [Ids, Ids], ([ids, more]) =>
    isPart(Shop.role(ids), Shop.role([...ids, ...more])),
  );

  it.prop("does not know in which order it got them", [Ids], ([ids]) => {
    expect(Shop.role(ids.toReversed())).toEqual(Shop.role(ids));
  });

  it.prop("stays complete without one Ability, and keeps all it can", [Ids, Id], ([ids, id]) => {
    const role = Shop.role(ids);
    const rest = Shop.without(role, id);
    expect(rest).not.toContain(id);
    expect(Shop.role(rest)).toEqual(rest);
    for (const lost of role.filter((one) => !rest.includes(one))) {
      expect(Shop.role([lost])).toContain(id);
    }
  });

  it("forgets a name that the shop does not know any more", () => {
    expect(Shop.role(["orders.old", "orders.pack"])).toEqual(["orders.see", "orders.pack"]);
  });
});

describe("a set of addresses", () => {
  it("names each address in full", () => {
    expect(payments.all).toEqual(["GET /admin/payments", "POST /admin/payments/:id/refund"]);
  });

  it("takes a folder with everything inside it, and nothing with a similar name", () => {
    const some = Route.group("/admin", ["GET /a", "POST /a/b", "GET /ab", "GET /b/a"]);
    expect(some.under("/a").all).toEqual(["GET /admin/a", "POST /admin/a/b"]);
  });

  it.prop(
    "has two parts for each choice, and together they are the whole",
    [
      Schema.Array(
        Schema.Literals(["GET /", "GET /:id", "POST /:id", "POST /batch", "DELETE /:id"]),
      ),
    ],
    ([keys]) => {
      const parts = [...products.pick(keys).all, ...products.omit(keys).all];
      expect(new Set(parts)).toEqual(new Set(products.all));
      const byUse = [...Route.reads(products).all, ...Route.writes(products).all];
      expect(byUse.toSorted()).toEqual(products.all.toSorted());
    },
  );
});

describe("a request", () => {
  it.each([
    ["GET /admin/orders", ["orders.see"]],
    ["HEAD /admin/orders/1", ["orders.see"]],
    ["GET /admin/orders/1/changes/", ["orders.see"]],
    ["POST /admin/orders/1/cancel", ["orders.change"]],
    ["POST /admin/orders/1/fulfillments", ["orders.pack"]],
    ["POST /admin/orders/1/fulfillments/2/shipments", ["orders.pack"]],
    ["POST /admin/products/batch", ["products.publish"]],
    ["POST /admin/products/1", ["products.write"]],
    [`POST /admin/products/${"1".repeat(300)}`, ["products.write"]],
    ["GET /admin/users/me", []],
  ])("%s asks for %j", (request, expected) => {
    expect(names(Shop.asks(request) ?? [])).toEqual(expected);
    expect(Shop.asks(request)).toBeDefined();
  });

  it.each([
    "GET /admin/users/1",
    "DELETE /admin/products/1",
    "POST /admin/products/1/options",
    "PATCH /admin/orders/1",
    "GET /admin/Orders",
    "GET /admin//orders",
    "GET /admin",
  ])("%s is only for the owners", (request) => {
    expect(Shop.asks(request)).toBeUndefined();
  });

  it("does not decode the path, because the server does not either", () => {
    // The route `/:id` answers this, with “batch” as the ID.
    expect(names(Shop.asks("POST /admin/products/%62atch") ?? [])).toEqual(["products.write"]);
  });

  it("asks for more when it sends a field that needs it", () => {
    expect(names(Shop.asks("POST /admin/products/1", ["title", "status"]) ?? [])).toEqual([
      "products.write",
      "products.publish",
    ]);
  });
});

describe("a declaration", () => {
  // The compiler refuses these mistakes. Types that forgot their names get this far.
  const made = (...abilities: readonly [Ability.Ability, ...ReadonlyArray<Ability.Ability>]) => {
    const areas = Object.fromEntries([["Orders", abilities]]);
    const privateData: ReadonlyArray<string> = [];
    return () => Access.make({ payments }, { everybody: [], areas, onlyOwners: [], privateData });
  };
  const all = Ability.make("payments.all", { ...text, opens: [payments] });

  it("has an owner for each address, and only one", () => {
    expect(made(all)).not.toThrow();
    expect(made(all, refund, change, see)).toThrow("“POST /admin/payments/:id/refund” has two");
    expect(made({ ...all, opens: [] })).toThrow("“GET /admin/payments” has no owner");
  });

  it("has everything that its Abilities need", () => {
    expect(made(all, { ...pack, opens: [] })).toThrow("needs orders.see");
  });
});

describe("a policy", () => {
  const Policies = Schema.Record(Schema.Literals(["Tienda", "Gestión"]), Ids);

  it.prop("becomes the next one with its difference", [Policies, Policies], ([one, other]) => {
    const before = Policy.settle(Shop, rules, one);
    const after = Policy.settle(Shop, rules, other);
    const changes = new Map(Policy.diff(before, after).map((change) => [change.group, change]));
    for (const group of Object.keys(after)) {
      const { gives = [], takes = [] } = changes.get(group) ?? {};
      const held = [...(before[group] ?? []), ...gives].filter((id) => !takes.includes(id));
      expect(Shop.role(held)).toEqual(after[group]);
    }
    expect(Policy.diff(after, after)).toEqual([]);
  });

  it("always gives everything to the owners", () => {
    expect(Policy.settle(Shop, rules, { Administradores: [] })).toEqual({
      Administradores: Shop.ids,
    });
  });

  it("does not let an Operator give what they do not have", () => {
    const before = Policy.settle(Shop, rules, { Tienda: ["orders.see"] });
    const after = { Tienda: ["orders.refund"] };
    const by = Shop.role(["orders.change"]);
    expect(Policy.review(Shop, rules, { before, after, by })).toEqual(
      Result.fail("You cannot give “Give money back”, because you do not have it yourself."),
    );
    expect(Result.isSuccess(Policy.review(Shop, rules, { before, after, by: Shop.ids }))).toBe(
      true,
    );
  });
});

describe("a decision", () => {
  const MINUTE = 60_000;
  const now = 1000 * MINUTE;
  const policy = Policy.settle(Shop, rules, { Tienda: ["orders.pack"], Gestión: Shop.ids });
  const marta = { groups: ["Tienda"], own: [], loans: [], provedAt: now };

  it("names the groups that can", () => {
    expect(Decision.decide(Shop, policy, marta, refund, now)).toEqual({
      _tag: "Refused",
      missing: "orders.refund",
      holders: ["Gestión", "Administradores"],
    });
  });

  it("knows nothing of a group that left the policy", () => {
    const gone = { ...marta, groups: ["Almacén"] };
    expect(Decision.decide(Shop, policy, gone, see, now)._tag).toBe("Refused");
  });

  it("ends a loan at its time", () => {
    const loans = [{ ability: "orders.refund", until: now + MINUTE }] as const;
    const lent = { ...marta, loans };
    expect(Decision.decide(Shop, policy, lent, refund, now)._tag).toBe("Granted");
    expect(Decision.decide(Shop, policy, lent, refund, now + MINUTE)._tag).toBe("Refused");
  });

  it("asks for the passkey again after the time of the proof", () => {
    const nuria = { ...marta, groups: ["Gestión"] };
    const at = (minutes: number) =>
      Decision.decide(Shop, policy, nuria, refund, now + minutes * MINUTE)._tag;
    expect([at(15), at(16)]).toEqual(["Granted", "Stale"]);
    expect(Decision.decide(Shop, policy, nuria, see, now * 2)._tag).toBe("Granted");
  });

  it("does not ask a program for a passkey", () => {
    const key = {
      groups: [],
      own: Shop.role(["orders.refund"]),
      loans: [],
      provedAt: Number.POSITIVE_INFINITY,
    };
    expect(Decision.decide(Shop, policy, key, refund, now)._tag).toBe("Granted");
  });
});

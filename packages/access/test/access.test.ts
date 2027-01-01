import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import * as Ability from "~/ability";
import * as Access from "~/access";
import * as Decision from "~/decision";
import * as Policy from "~/policy";

const text = { title: "It", did: "did it" };
const see = Ability.make("orders.see", {
  ...text,
  opens: ["GET /admin/orders/*", "GET /admin/payments/*"],
  shows: ["Order", "Customer"],
});
const pack = Ability.make("orders.pack", {
  ...text,
  opens: ["POST /admin/orders/:id/fulfillments/*"],
  needs: [see],
});
const change = Ability.make("orders.change", {
  ...text,
  opens: ["POST /admin/orders/*"],
  needs: [see],
});
const refund = Ability.make("orders.refund", {
  ...text,
  title: "Give money back",
  opens: ["POST /admin/payments/:id/refund"],
  needs: [change],
  proof: "15 minutes",
});
const look = Ability.make("products.see", { ...text, opens: ["GET /admin/products/*"] });
const write = Ability.make("products.write", {
  ...text,
  opens: ["POST /admin/products/:id"],
  needs: [look],
});
const publish = Ability.make("products.publish", {
  ...text,
  opens: ["POST /admin/products/:id {status}", "POST /admin/products/batch"],
  needs: [write],
});
const Shop = Access.make({ Orders: [see, pack, change, refund], Products: [look, write, publish] });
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

describe("an address", () => {
  it.each([
    ["GET", "/admin/orders", ["orders.see"]],
    ["HEAD", "/admin/orders/1", ["orders.see"]],
    ["GET", "/admin/orders/1/changes/", ["orders.see"]],
    ["POST", "/admin/orders/1/cancel", ["orders.change"]],
    ["POST", "/admin/orders/1/fulfillments", ["orders.pack"]],
    ["POST", "/admin/orders/1/fulfillments/2/shipments", ["orders.pack"]],
    ["POST", "/admin/products/batch", ["products.publish"]],
    ["POST", "/admin/products/1", ["products.write"]],
    ["DELETE", "/admin/products/1", []],
    ["POST", "/admin/products/1/options", []],
    ["GET", "/admin/Orders", []],
    ["GET", "/admin", []],
  ])("%s %s asks for %j", (method, path, expected) => {
    expect(names(Shop.asks(method, path))).toEqual(expected);
  });

  it("asks for more when the request sends a field that needs it", () => {
    expect(names(Shop.asks("POST", "/admin/products/1", ["title", "status"]))).toEqual([
      "products.write",
      "products.publish",
    ]);
  });

  it("refuses a declaration with two owners, or with a field alone", () => {
    const again = Ability.make("orders.again", { ...text, opens: ["GET /admin/orders/*"] });
    const alone = Ability.make("orders.alone", { ...text, opens: ["POST /admin/x/:id {status}"] });
    expect(() => Access.make({ Orders: [see, again] })).toThrow("Both orders.see and orders.again");
    expect(() => Access.make({ Orders: [alone] })).toThrow("an address that nobody opens");
    expect(() => Access.make({ Orders: [pack] })).toThrow("needs orders.see");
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

import type { Ability } from "./ability";
import { book } from "./address";

type Areas = Readonly<Record<string, readonly [Ability, ...ReadonlyArray<Ability>]>>;

export interface Area<Id extends string = string> {
  readonly name: string;
  /** From the smallest right to the largest. */
  readonly abilities: ReadonlyArray<Ability<Id>>;
}

/**
 * All the Abilities of a shop, and how they depend on each other.
 *
 * A role is a list of Abilities that is complete: it holds everything that its
 * members need, in the order of the declaration, each one time. So two equal roles
 * are equal lists, also after a trip through the database.
 */
export interface Access<Id extends string = string> {
  readonly areas: ReadonlyArray<Area<Id>>;
  readonly ids: ReadonlyArray<Id>;
  readonly get: (id: Id) => Ability<Id>;
  /** The smallest role that holds all of these. Names that it does not know fall away. */
  readonly role: (ids: Iterable<string>) => ReadonlyArray<Id>;
  /** The largest part of a role that works without this Ability. */
  readonly without: (role: Iterable<Id>, id: Id) => ReadonlyArray<Id>;
  /**
   * Every Ability that this request needs. Empty when no Ability opens the
   * address: then only those who can do everything may use it.
   */
  readonly asks: (
    method: string,
    path: string,
    fields?: ReadonlyArray<string>,
  ) => ReadonlyArray<Ability<Id>>;
  /** The Abilities that show this kind of private data. Empty for data that is not private. */
  readonly showing: (entity: string) => ReadonlyArray<Ability<Id>>;
}

type IdOf<A extends Areas> = A[keyof A][number]["id"];
export type IdIn<A> = A extends Access<infer Id> ? Id : never;

/**
 * Collects the Abilities of a shop by area.
 *
 * @example
 * ```ts
 * const Shop = Access.make({ Orders: [see, pack, refund] });
 *
 * Shop.role(["orders.refund"]); // ["orders.see", "orders.refund"]
 * Shop.asks("POST", "/admin/payments/pay_1/refund"); // [refund]
 * ```
 */
export const make = <const A extends Areas>(declared: A): Access<IdOf<A>> => {
  type Id = IdOf<A>;
  // The keys of `A` give each Ability its exact name, and `Object.entries` forgets them.
  const areas = Object.entries(declared).map(([name, abilities]) => ({
    name,
    abilities: abilities as ReadonlyArray<Ability<Id>>,
  }));
  const all = areas.flatMap(({ abilities }) => abilities);
  const byId = new Map<string, Ability<Id>>(all.map((ability) => [ability.id, ability]));
  if (byId.size !== all.length) {
    throw new Error("Two Abilities have the same name.");
  }

  const reach = new Map<string, ReadonlySet<string>>();
  for (const ability of all) {
    const missing = ability.needs.find(({ id }) => !byId.has(id));
    if (missing) {
      throw new Error(`${ability.id} needs ${missing.id}, and no area has it.`);
    }
    reach.set(ability.id, reachOf(ability));
  }

  const ids = all.map(({ id }) => id);
  const role = (wanted: Iterable<string>) => {
    const held = new Set([...wanted].flatMap((id) => [...(reach.get(id) ?? [])]));
    return ids.filter((id) => held.has(id));
  };
  const addresses = book(all);

  return {
    areas,
    ids,
    get: (id) => {
      const found = byId.get(id);
      if (found === undefined) {
        throw new Error(`No Ability has the name ${id}.`);
      }
      return found;
    },
    role,
    without: (held, id) => {
      const rest = new Set(held);
      return ids.filter((one) => rest.has(one) && !reach.get(one)?.has(id));
    },
    asks: (method, path, fields = []) => addresses.ownersOf(method, path, fields),
    showing: (entity) => all.filter(({ shows }) => shows.includes(entity)),
  };
};

const reachOf = (ability: Ability): ReadonlySet<string> =>
  new Set([ability.id, ...ability.needs.flatMap((need) => [...reachOf(need)])]);

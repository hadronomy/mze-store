import * as FindMyWay from "effect/http/FindMyWay";
import type { Ability } from "./ability";
import { addressesOf } from "./route";
import type { Address, AddressIn, Routes } from "./route";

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
   * Every Ability that a request needs, such as `POST /admin/payments/pay_1/refund`.
   * An empty list is for everybody. Nothing at all is only for the owners, and this
   * is also the answer for an address that the shop does not know.
   */
  readonly asks: (
    request: string,
    fields?: ReadonlyArray<string>,
  ) => ReadonlyArray<Ability<Id>> | undefined;
  /** The Abilities that show this kind of private data. Empty for data that is not private. */
  readonly showing: (entity: string) => ReadonlyArray<Ability<Id>>;
}

type IdOf<A extends Areas> = A[keyof A][number]["id"];
export type IdIn<A> = A extends Access<infer Id> ? Id : never;

type Opened<A> = A extends Ability<string, infer Route> ? Route : never;
type Shown<A> = A extends Ability<string, Address, infer Kind> ? Kind : never;

/** No value has this type. The compiler prints its name, and so the sentence. */
interface Mistake<Sentence extends string> {
  readonly mistake: Sentence;
}

/** Accepts everything until there is a sentence about what is wrong. */
type Without<Sentence extends string> = [Sentence] extends [never] ? unknown : Mistake<Sentence>;

type Checked<
  Area extends ReadonlyArray<Ability>,
  All extends Ability,
  Taken extends Address,
  Kind extends string,
> = {
  readonly [I in keyof Area]: Without<
    | `${Extract<Opened<Area[I]>, Taken | Opened<Exclude<All, { readonly id: Area[I]["id"] }>>>} has two owners`
    | `${Exclude<Shown<Area[I]>, Kind>} is not a kind of private data`
  >;
};

interface Declaration<
  Known extends Address,
  A extends Areas,
  Everybody extends Address,
  Owners extends Address,
  Kind extends string,
> {
  /** What everybody can use who can sign in. */
  readonly everybody: ReadonlyArray<Routes<Everybody>>;
  readonly areas: A & {
    readonly [Name in keyof A]: Checked<A[Name], A[keyof A][number], Everybody | Owners, Kind>;
  };
  /** What no Ability gives, because only the owners need it. */
  readonly onlyOwners: ReadonlyArray<Routes<Owners>> &
    Without<
      | `${Exclude<Known, Opened<A[keyof A][number]> | Everybody | Owners>} has no owner`
      | `${Extract<Owners, Everybody>} has two owners`
    >;
  /** The kinds of data that not every Operator can see. */
  readonly privateData: ReadonlyArray<Kind> &
    Without<`${Exclude<Kind, Shown<A[keyof A][number]>>} is shown by nobody`>;
}

/**
 * Gives every address of an API exactly one owner: an Ability, everybody, or only
 * the owners of the shop. The compiler refuses an address that has none or two, and
 * so does the program when it starts.
 *
 * @example
 * ```ts
 * const Shop = Access.make({ orders, payments, users }, {
 *   everybody: [users.pick(["GET /me"])],
 *   areas: { Orders: [see, pack, refund] },
 *   onlyOwners: [users.omit(["GET /me"])],
 *   privateData: ["Order", "Customer"],
 * });
 *
 * Shop.role(["orders.refund"]); // ["orders.see", "orders.refund"]
 * Shop.asks("POST /admin/payments/pay_1/refund"); // [refund]
 * ```
 */
export const make = <
  const Api extends Readonly<Record<string, Routes>>,
  const A extends Areas,
  Everybody extends Address = never,
  Owners extends Address = never,
  const Kind extends string = never,
>(
  api: Api,
  declared: Declaration<AddressIn<Api[keyof Api]>, A, Everybody, Owners, Kind>,
): Access<IdOf<A>> => {
  type Id = IdOf<A>;
  const declaredAreas: Areas = declared.areas;
  // The keys of `A` give each Ability its exact name, and `Object.entries` forgets them.
  const areas = Object.entries(declaredAreas).map(([name, abilities]) => ({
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

  const unseen = declared.privateData.find(
    (kind) => !all.some(({ shows }) => shows.includes(kind)),
  );
  if (unseen !== undefined) {
    throw new Error(`“${unseen}” is shown by nobody.`);
  }

  const ids = all.map(({ id }) => id);
  const role = (wanted: Iterable<string>) => {
    const held = new Set([...wanted].flatMap((id) => [...(reach.get(id) ?? [])]));
    return ids.filter((id) => held.has(id));
  };
  const asks = ownersIn<Ability<Id>>(addressesOf(Object.values(api)), [
    [[], addressesOf(declared.everybody)],
    [undefined, addressesOf(declared.onlyOwners)],
    ...all.map((ability) => [[ability], ability.opens] as const),
  ]);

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
    asks,
    showing: (entity) => all.filter(({ shows }) => shows.includes(entity)),
  };
};

const reachOf = (ability: Ability): ReadonlySet<string> =>
  new Set([ability.id, ...ability.needs.flatMap((need) => [...reachOf(need)])]);

/** Who may use a part of the API: these Abilities, or `undefined` for only the owners. */
type Share<A> = readonly [owners: ReadonlyArray<A> | undefined, addresses: ReadonlyArray<Address>];

/** Finds the owners of a request. Each address must be in exactly one share. */
const ownersIn = <A>(api: ReadonlyArray<Address>, shares: ReadonlyArray<Share<A>>) => {
  const byAddress = new Map<string, ReadonlyArray<A> | undefined>();
  for (const [who, addresses] of shares) {
    for (const address of addresses) {
      if (byAddress.has(address)) {
        throw new Error(`“${address}” has two owners.`);
      }
      byAddress.set(address, who);
    }
  }

  const router = FindMyWay.make<Address>({
    // Express finds a route before it decodes the path. To decode it here would give
    // `/products/%62atch` another owner than the one of the route that answers.
    ...FindMyWay.strictConfig,
    ignoreTrailingSlash: true,
    // The ID of an uploaded file is its whole name.
    maxParamLength: Number.POSITIVE_INFINITY,
  });
  for (const address of api) {
    if (!byAddress.has(address)) {
      throw new Error(`“${address}” has no owner.`);
    }
    router.on(methodOf(address), pathOf(address), address);
  }

  return (request: string, fields: ReadonlyArray<string> = []) => {
    const method = methodOf(request);
    const found = router.find(method === "HEAD" ? "GET" : method, pathOf(request));
    const own = found && byAddress.get(found.handler);
    return (
      own && [
        ...new Set([
          ...own,
          ...fields.flatMap((field) => byAddress.get(`${found.handler} {${field}}`) ?? []),
        ]),
      ]
    );
  };
};

const methodOf = (request: string) => request.slice(0, request.indexOf(" "));
const pathOf = (request: string): `/${string}` => `/${request.slice(request.indexOf("/") + 1)}`;

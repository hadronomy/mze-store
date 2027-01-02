type Method = "GET" | "POST" | "DELETE";

/** A method and a path. Below a group, the path is the part after the group. */
export type Address = `${Method} /${string}`;

/**
 * A set of addresses of the admin API. The type names each address, so that the
 * compiler can compare two sets.
 */
export interface Routes<out A extends Address = Address> {
  readonly all: ReadonlyArray<A>;
}

export type AddressIn<Set> = Set extends Routes<infer A> ? A : never;

type Join<
  Base extends `/${string}`,
  Key extends Address,
> = Key extends `${infer M extends Method} /`
  ? `${M} ${Base}`
  : Key extends `${infer M extends Method} ${infer Path}`
    ? `${M} ${Base}${Path}`
    : never;

/** Each folder of a path: `/:id/transfer/cancel` has three. */
type FolderOf<
  Path extends string,
  Above extends string = "",
> = Path extends `/${infer First}/${infer Rest}`
  ? `${Above}/${First}` | FolderOf<`/${Rest}`, `${Above}/${First}`>
  : `${Above}${Path}`;

type Under<Key extends Address, Folder extends string> = Extract<
  Key,
  `${string} ${Folder}` | `${string} ${Folder}/${string}`
>;

/** Every address that starts with the same word. Each function gives a smaller set. */
export interface Group<Base extends `/${string}`, Key extends Address> extends Routes<
  Join<Base, Key>
> {
  /** Only these. */
  readonly pick: <const K extends Key>(keys: ReadonlyArray<K>) => Group<Base, K>;
  /** All but these. */
  readonly omit: <const K extends Key>(keys: ReadonlyArray<K>) => Group<Base, Exclude<Key, K>>;
  /** This folder, with everything inside it. */
  readonly under: <const F extends FolderOf<Key extends `${Method} ${infer Path}` ? Path : never>>(
    folder: F,
  ) => Group<Base, Under<Key, F>>;
  /**
   * The same addresses, but only for a request that sends one of these fields. Who
   * owns a field adds to who owns the address: a request needs both.
   */
  readonly sending: <const Field extends string>(
    ...fields: ReadonlyArray<Field>
  ) => Routes<`${Join<Base, Key>} {${Field}}`>;
}

// Two signatures: for the compiler, a template of generic parts is only a `string`.
function join<Base extends `/${string}`, Key extends Address>(
  base: Base,
  key: Key,
): Join<Base, Key>;
function join(base: string, key: string): string {
  const at = key.indexOf("/");
  const path = key.slice(at);
  return `${key.slice(0, at)}${base}${path === "/" ? "" : path}`;
}

/**
 * Declares the addresses below one path, and how to take a part of them.
 *
 * @example
 * ```ts
 * const orders = Route.group("/admin/orders", ["GET /", "POST /:id", "POST /:id/cancel"]);
 *
 * orders.pick(["POST /:id/cancel"]).all; // ["POST /admin/orders/:id/cancel"]
 * ```
 */
export const group = <const Base extends `/${string}`, const Key extends Address>(
  base: Base,
  keys: ReadonlyArray<Key>,
): Group<Base, Key> => ({
  all: keys.map((key) => join(base, key)),
  pick: (wanted) => group(base, wanted),
  omit: <const K extends Key>(unwanted: ReadonlyArray<K>) => {
    const gone = new Set<Address>(unwanted);
    return group(
      base,
      keys.filter((key): key is Exclude<Key, K> => !gone.has(key)),
    );
  },
  under: (folder) =>
    group(
      base,
      keys.filter((key): key is Under<Key, typeof folder> => {
        const path = key.slice(key.indexOf("/"));
        return path === folder || path.startsWith(`${folder}/`);
      }),
    ),
  sending: (...fields) => ({
    all: keys.flatMap((key) => fields.map((field) => `${join(base, key)} {${field}}` as const)),
  }),
});

type Read = `GET ${string}`;

const isRead = <A extends Address>(address: A): address is Extract<A, Read> =>
  address.startsWith("GET ");

/** Everything in these sets that only shows something. */
export const reads = <A extends Address>(
  ...sets: ReadonlyArray<Routes<A>>
): Routes<Extract<A, Read>> => ({ all: addressesOf(sets).filter(isRead) });

/** Everything in these sets that changes something. */
export const writes = <A extends Address>(
  ...sets: ReadonlyArray<Routes<A>>
): Routes<Exclude<A, Read>> => ({
  all: addressesOf(sets).filter((address): address is Exclude<A, Read> => !isRead(address)),
});

/** The addresses of several sets, one after the other. */
export const addressesOf = <A extends Address>(sets: ReadonlyArray<Routes<A>>): ReadonlyArray<A> =>
  sets.flatMap(({ all }) => all);

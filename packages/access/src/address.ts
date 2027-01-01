import type { Address } from "./ability";

/** What one place of the tree holds: for each method, its owner and the owners of single fields. */
interface Opening<A> {
  owner?: A;
  readonly fields: Map<string, A>;
}

interface Node<A> {
  readonly parts: Map<string, Node<A>>;
  any?: Node<A>;
  readonly here: Map<string, Opening<A>>;
  readonly below: Map<string, Opening<A>>;
}

const empty = <A>(): Node<A> => ({ parts: new Map(), here: new Map(), below: new Map() });

const read = (address: Address) => {
  const [method = "", path = "", field] = address.split(" ");
  const parts = partsOf(path);
  const isBelow = parts.at(-1) === "*";
  return {
    method,
    parts: isBelow ? parts.slice(0, -1) : parts,
    isBelow,
    field: field?.slice(1, -1),
  };
};

const partsOf = (path: string) => path.split("/").filter((part) => part !== "");

const childOf = <A>(node: Node<A>, part: string): Node<A> => {
  if (part.startsWith(":")) {
    return (node.any ??= empty());
  }
  const found = node.parts.get(part) ?? empty<A>();
  node.parts.set(part, found);
  return found;
};

const openingIn = <A>(openings: Map<string, Opening<A>>, method: string): Opening<A> => {
  const found = openings.get(method) ?? { fields: new Map<string, A>() };
  openings.set(method, found);
  return found;
};

/** The one that owns an address: a word before `:id`, and `:id` before `/*`. */
const find = <A>(
  node: Node<A>,
  parts: ReadonlyArray<string>,
  method: string,
): Opening<A> | undefined => {
  const [part, ...rest] = parts;
  const below = node.below.get(method);
  if (part === undefined) {
    return node.here.get(method) ?? below;
  }
  const word = node.parts.get(part);
  return (word && find(word, rest, method)) ?? (node.any && find(node.any, rest, method)) ?? below;
};

/** An owner of a field whose address has no owner. */
const lonelyIn = <A>(node: Node<A>): A | undefined => {
  const openings = [...node.here.values(), ...node.below.values()];
  const [owner] = openings.flatMap(({ owner, fields }) =>
    owner === undefined ? [...fields.values()] : [],
  );
  return (
    owner ??
    [...node.parts.values(), ...(node.any ? [node.any] : [])]
      .map(lonelyIn)
      .find((found) => found !== undefined)
  );
};

export interface Book<A> {
  /** Everybody who must agree to this request. Empty when nobody owns the address. */
  readonly ownersOf: (
    method: string,
    path: string,
    fields: ReadonlyArray<string>,
  ) => ReadonlyArray<A>;
}

/** Sorts addresses by owner. Two owners of one address are a mistake in the declaration. */
export const book = <A extends { readonly id: string; readonly opens: ReadonlyArray<Address> }>(
  owners: ReadonlyArray<A>,
): Book<A> => {
  const root = empty<A>();
  const claim = (address: Address, owner: A) => {
    const { method, parts, isBelow, field } = read(address);
    const node = parts.reduce(childOf, root);
    const opening = openingIn(isBelow ? node.below : node.here, method);
    const other = field === undefined ? opening.owner : opening.fields.get(field);
    if (other) {
      throw new Error(`Both ${other.id} and ${owner.id} open “${address}”.`);
    }
    if (field === undefined) {
      opening.owner = owner;
    } else {
      opening.fields.set(field, owner);
    }
  };
  for (const owner of owners) {
    for (const address of owner.opens) {
      claim(address, owner);
    }
  }
  const lonely = lonelyIn(root);
  if (lonely) {
    throw new Error(
      `${lonely.id} opens one field of an address that nobody opens. Open the same address first.`,
    );
  }

  return {
    ownersOf: (method, path, fields) => {
      const opening = find(root, partsOf(path), method === "HEAD" ? "GET" : method);
      // A field adds to the owner of the address. Alone, it says nothing about the rest.
      return opening?.owner === undefined
        ? []
        : [
            ...new Set([
              opening.owner,
              ...fields.flatMap((field) => opening.fields.get(field) ?? []),
            ]),
          ];
    },
  };
};

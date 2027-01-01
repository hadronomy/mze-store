import { Array, HashMap, HashSet, Option, Result, Struct } from "effect";
import * as Information from "./information";
import * as Lines from "./lines";
import { Listing, Product, Variant } from "./listing";
import type { ListingChange, Listings, Price, ProductId, Proposal, VariantId } from "./listing";
import * as Offer from "./offer";
import * as Relation from "./relation";

/** One Product that an import cannot take, and why. */
export interface Problem {
  readonly odooId: number;
  readonly name: string;
  readonly reason: string;
}

export interface Input {
  readonly live: Listings<"Live">;
  readonly sold: ReadonlyArray<Offer.Identified>;
  /** What Odoo sells, and nobody can arrange. Its Products stay as they are. */
  readonly refused: ReadonlyArray<Problem>;
  readonly book: Offer.Book;
  /** Every Product that came from Odoo, sold or not, and its Odoo ID. An import leaves the others alone. */
  readonly imported: ReadonlyMap<ProductId, number>;
  /** The Variants in open Orders. */
  readonly ordered: HashSet.HashSet<VariantId>;
  /** The proposals that an Operator approves with this import. */
  readonly approved: ReadonlyMap<VariantId, Proposal>;
  /** The Products that waited to leave the shop, and that an Operator takes out with this import. */
  readonly takenOut: ReadonlySet<ProductId>;
}

export interface Decision {
  readonly wanted: Listings<"Wanted">;
  readonly problems: ReadonlyArray<Problem>;
}

/** What one Product would become. After a failure, it stays as it is now. */
interface Candidate {
  readonly id: ProductId;
  readonly odooId: number;
  readonly name: string;
  readonly now: Offer.Offer | undefined;
  readonly next: Result.Result<Offer.Offer, string>;
}

/**
 * Decides what the shop shows after an import.
 *
 * Each Product is either all new or all as it was. One that the shop cannot
 * sell keeps its last good version, and the others go on.
 */
export const from = ({
  live,
  sold,
  refused,
  book,
  imported,
  ordered,
  approved,
  takenOut,
}: Input): Decision => {
  const shelf = new Map(Offer.all(live).map((offer) => [offer.product.id, offer]));
  const candidates = sold.map((identified): Candidate => {
    const now = shelf.get(identified.id);
    const next = Offer.make(identified, book).pipe(
      Result.map((offer) => (now ? keepingOperatorsPart(now, offer, approved) : offer)),
      Result.flatMap((offer) =>
        keepingOrders(
          now,
          offer,
          ordered,
          (title) =>
            `Odoo does not sell “${title}” any more, but it is in an open Order. Ship the Order, then import again.`,
        ),
      ),
    );
    const { id: odooId, name } = identified.item.template;
    return { id: identified.id, odooId, name, now, next };
  });

  const isSold = new Set(sold.map(({ id }) => id));
  const claimed = namesOf(candidates);
  const isRefused = new Set(refused.map(({ odooId }) => odooId));
  const [gone, staying] = Array.partition(
    [...shelf.values()].filter(({ product }) => !isSold.has(product.id)),
    (offer) => {
      const odooId = imported.get(offer.product.id);
      return odooId === undefined || isRefused.has(odooId)
        ? Result.fail(offer)
        : Result.succeed(offer);
    },
  );
  // Other Products sell the same goods now, so nothing leaves the shop.
  const inOtherParts = new Set(candidates.map(({ odooId }) => odooId));
  const waits = waitingToLeave(
    gone.filter(({ product }) => !inOtherParts.has(imported.get(product.id) ?? 0)),
    takenOut,
  );

  const { wanted, problems } = settle(candidates, [
    ...staying,
    ...gone.map((offer) => (waits.has(offer.product.id) ? held(offer) : retired(offer, claimed))),
  ]);
  return { wanted, problems: [...refused, ...problems] };
};

export interface UndoInput {
  readonly live: Listings<"Live">;
  /** What the import set out to change. */
  readonly change: ListingChange;
  readonly ordered: HashSet.HashSet<VariantId>;
  readonly odooIds: ReadonlyMap<ProductId, number>;
  /** New IDs for the Variants that the import removed. Medusa never gives an old one again. */
  readonly renewed: ReadonlyMap<VariantId, VariantId>;
}

/**
 * Decides what the shop shows when an Operator takes an import back.
 *
 * It aims at the records from before the import, so it also works after an
 * import that stopped halfway. A Product that the import created keeps the texts
 * that an Operator wrote since then, and leaves the shop.
 */
export const undo = ({ live, change, ordered, odooIds, renewed }: UndoInput): Decision => {
  const touched = Lines.productsOf(change);
  const removed = Map.groupBy(
    HashMap.toValues(change.Variant).flatMap((edit) => (isRemoved(edit) ? [edit.before] : [])),
    ({ product }) => product,
  );
  const [offers, untouched] = Array.partition(Offer.all(live), (offer) =>
    touched.has(offer.product.id) ? Result.succeed(offer) : Result.fail(offer),
  );
  const [existing, created] = Array.partition(offers, (offer) =>
    Option.exists(HashMap.get(change.Product, offer.product.id), isAdded)
      ? Result.fail(offer)
      : Result.succeed(offer),
  );

  const candidates = existing.map((now): Candidate => {
    const { id, title } = now.product;
    const returning = (removed.get(id) ?? []).flatMap((variant) => {
      const newId = renewed.get(variant.id);
      return newId === undefined ? [] : [{ ...variant, id: newId }];
    });
    const before: Offer.Offer = {
      product: Option.match(HashMap.get(change.Product, id), {
        onNone: () => now.product,
        onSome: (edit) => keepingOwn(now.product, productBefore(edit)),
      }),
      variants: [
        ...now.variants.flatMap((variant) =>
          Option.match(HashMap.get(change.Variant, variant.id), {
            onNone: () => [variant],
            onSome: (edit) => variantBefore(edit),
          }),
        ),
        ...returning,
      ],
    };
    return {
      id,
      odooId: odooIds.get(id) ?? 0,
      name: title,
      now,
      next: keepingOrders(
        now,
        before,
        ordered,
        (variant) => `“${variant}” is in an open Order, so this Product stays as it is.`,
      ),
    };
  });
  const claimed = namesOf(candidates);

  return settle(candidates, [...untouched, ...created.map((offer) => retired(offer, claimed))]);
};

const isAdded = Relation.Edit(Product).guards.Added;
const isRemoved = Relation.Edit(Variant).guards.Removed;
const variantBefore = Relation.Edit(Variant).match({
  Added: (): ReadonlyArray<Variant> => [],
  Changed: ({ before }) => [before],
  Removed: ({ before }) => [before],
});
const productBefore = Relation.Edit(Product).match({
  Added: ({ after }) => after,
  Changed: ({ before }) => before,
  Removed: ({ before }) => before,
});

/**
 * Refuses every Product that wants a name which another Product has, until no
 * name is contested. This ends: each round refuses at least one Product, and
 * what the shop shows now has no contested name.
 */
const settle = (
  candidates: ReadonlyArray<Candidate>,
  others: ReadonlyArray<Offer.Offer>,
): Decision => {
  const offers = [
    ...others,
    ...candidates.flatMap(({ now, next }) =>
      Result.getOrElse(Result.map(next, Array.of), () => (now ? [now] : [])),
    ),
  ];
  const records = {
    Product: offers.map(({ product }) => product),
    Variant: offers.flatMap(({ variants }) => variants),
  };
  const lost = refusals(offers, records);
  if (!candidates.some(({ id, next }) => Result.isSuccess(next) && lost.has(id))) {
    return {
      wanted: Result.getOrThrow(Listing.state("Wanted", records)),
      problems: candidates.flatMap(({ odooId, name, next }) =>
        Result.isFailure(next) ? [{ odooId, name, reason: next.failure }] : [],
      ),
    };
  }

  return settle(
    candidates.map((candidate) => {
      const reason = lost.get(candidate.id);
      return Result.isSuccess(candidate.next) && reason !== undefined
        ? { ...candidate, next: Result.fail(reason) }
        : candidate;
    }),
    others,
  );
};

/** The Products that share a name with another record, and what to tell the Operator. */
const refusals = (
  offers: ReadonlyArray<Offer.Offer>,
  records: Parameters<typeof Listing.contests>[0],
): ReadonlyMap<ProductId, string> => {
  const owners = new Map(
    offers.flatMap(({ product, variants }) =>
      variants.map(({ id }) => [id as string, product] as const),
    ),
  );
  return new Map(
    Listing.contests(records)
      .toReversed()
      .flatMap(({ field, value, holders }) => {
        const products = holders.flatMap((holder) => owners.get(holder) ?? []);
        return products.map(({ id }) => {
          const other = products.find((product) => product.id !== id);
          const label = field === "barcode" ? "barcode" : "SKU";
          return [
            id,
            other
              ? `The ${label} “${value}” is also on “${other.title}”.`
              : `Two Variants have the ${label} “${value}”.`,
          ] as const;
        });
      }),
  );
};

/** Everything of `next`, except for what an Operator decides about a Product or wrote on it. */
const keepingOwn = (now: Product, next: Product): Product => ({
  ...Struct.omit(next, Information.fields),
  ...Information.follow(now, next.odoo),
  status: now.status,
});

/** The Operator owns what they wrote and the status, and approves what a Published Product costs. */
const keepingOperatorsPart = (
  now: Offer.Offer,
  { product, variants }: Offer.Offer,
  approved: ReadonlyMap<VariantId, Proposal>,
): Offer.Offer => {
  const live = new Map(now.variants.map((variant) => [variant.id, variant]));
  return {
    product: keepingOwn(now.product, product),
    variants:
      now.product.status === "published"
        ? variants.map((variant) =>
            priced(live.get(variant.id)?.price, variant, approved.get(variant.id)),
          )
        : variants,
  };
};

/** From this part of the old price on, a change can be a typing error. It waits for an Operator. */
const BIG_CHANGE = 0.3;
/** A price without tax is rounded to six decimals, so a change of exactly that part can look a little smaller. */
const ROUNDING = 1e-6;

/**
 * Uses the price from Odoo, or proposes it. An approval names the price that
 * the Operator saw, so a price that Odoo changed since then waits again.
 */
const priced = (now: Price | undefined, odoo: Variant, approved: Proposal | undefined): Variant => {
  const isSmall =
    now === odoo.price ||
    (now !== undefined &&
      odoo.price !== undefined &&
      Math.abs(odoo.price - now) < now * BIG_CHANGE - ROUNDING);
  const proposal = odoo.price ?? "none";
  if (isSmall || approved === proposal) {
    return odoo;
  }

  return {
    ...Struct.omit(odoo, ["price"]),
    ...(now === undefined ? null : { price: now }),
    proposal,
  };
};

/** When more Products than this leave at once, Odoo can have a mistake or a filter that is wrong. */
const MOST_LEAVING = 10;

/** The Products that a Shopper can still buy, although Odoo does not sell them. One that waits already waits on. */
const waitingToLeave = (
  gone: ReadonlyArray<Offer.Offer>,
  takenOut: ReadonlySet<ProductId>,
): ReadonlySet<ProductId> => {
  const [waiting, leaving] = Array.partition(
    gone.flatMap(({ product }) =>
      product.status === "published" && product.channel !== undefined && !takenOut.has(product.id)
        ? [product]
        : [],
    ),
    ({ id, proposal }) => (proposal === undefined ? Result.fail(id) : Result.succeed(id)),
  );
  return new Set(leaving.length > MOST_LEAVING ? [...waiting, ...leaving] : waiting);
};

const held = ({ product, variants }: Offer.Offer): Offer.Offer => ({
  product: Struct.assign(product, { proposal: "leave" as const }),
  variants: variants.map(Struct.omit(["proposal"])),
});

const keepingOrders = (
  now: Offer.Offer | undefined,
  offer: Offer.Offer,
  ordered: HashSet.HashSet<VariantId>,
  reason: (title: string) => string,
): Result.Result<Offer.Offer, string> => {
  const stays = new Set(offer.variants.map(({ id }) => id));
  const open = now?.variants.find(({ id }) => HashSet.has(ordered, id) && !stays.has(id));
  return open ? Result.fail(reason(Offer.titleOf(open.choice))) : Result.succeed(offer);
};

/** Out of the shop, and complete, so that it can come back. It gives up only the names that a sold Product claims, and its proposals: Odoo asks for nothing now. */
const retired = (
  { product, variants }: Offer.Offer,
  claimed: ReadonlySet<string>,
): Offer.Offer => ({
  product: Struct.omit(product, ["channel", "proposal"]),
  variants: variants.map(({ sku, stock, barcode, ...variant }) => ({
    ...Struct.omit(variant, ["proposal"]),
    ...(sku === undefined || claimed.has(sku) ? null : { sku }),
    ...(stock === undefined || claimed.has(stock) ? null : { stock }),
    ...(barcode === undefined || claimed.has(barcode) ? null : { barcode }),
  })),
});

const namesOf = (candidates: ReadonlyArray<Candidate>): ReadonlySet<string> =>
  new Set(
    candidates.flatMap(({ next }) =>
      Result.isSuccess(next)
        ? next.success.variants.flatMap(({ sku, barcode }) =>
            [sku, barcode].filter((name) => name !== undefined),
          )
        : [],
    ),
  );

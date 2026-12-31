import { Array, HashSet, Result, Struct } from "effect";
import { Listing } from "./listing";
import type { Listings, ProductId, VariantId } from "./listing";
import * as Offer from "./offer";

/** One Product that an import cannot take, and why. */
export interface Problem {
  readonly odooId: number;
  readonly name: string;
  readonly reason: string;
}

export interface Input {
  readonly live: Listings<"Live">;
  readonly sold: ReadonlyArray<Offer.Identified>;
  /** Every Product that came from Odoo, sold or not. An import leaves the others alone. */
  readonly imported: HashSet.HashSet<ProductId>;
  /** The Variants in open Orders. */
  readonly ordered: HashSet.HashSet<VariantId>;
  /** The waiting Variants that an Operator puts on sale with this import. */
  readonly approved: HashSet.HashSet<VariantId>;
}

export interface Decision {
  readonly wanted: Listings<"Wanted">;
  readonly problems: ReadonlyArray<Problem>;
}

/** What Odoo asks for one Product. After a failure, the Product stays as it is now. */
interface Proposal extends Offer.Identified {
  readonly now: Offer.Offer | undefined;
  readonly next: Result.Result<Offer.Offer, string>;
}

/**
 * Decides what the shop shows after an import.
 *
 * Each Product is either all new or all as it was. One that the shop cannot
 * sell keeps its last good version, and the others go on.
 */
export const from = ({ live, sold, imported, ordered, approved }: Input): Decision => {
  const shelf = new Map(Offer.all(live).map((offer) => [offer.product.id, offer]));
  const proposals = sold.map((identified): Proposal => {
    const now = shelf.get(identified.id);
    const next = Offer.make(identified).pipe(
      Result.map((offer) => (now ? keepingOperatorsPart(now, offer, approved) : offer)),
      Result.flatMap((offer) => keepingOrders(now, offer, ordered)),
    );
    return { ...identified, now, next };
  });

  const isSold = new Set(sold.map(({ id }) => id));
  const claimed = namesIn(
    proposals.flatMap(({ next }) => (Result.isSuccess(next) ? [next.success] : [])),
  );
  const others = [...shelf.values()].flatMap((offer) => {
    if (isSold.has(offer.product.id)) {
      return [];
    }
    return [HashSet.has(imported, offer.product.id) ? retired(offer, claimed) : offer];
  });

  return settle(proposals, others);
};

/**
 * Refuses every Product that wants a name which another Product has, until no
 * name is contested. This ends: each round refuses at least one Product, and
 * what the shop shows now has no contested name.
 */
const settle = (
  proposals: ReadonlyArray<Proposal>,
  others: ReadonlyArray<Offer.Offer>,
): Decision => {
  const offers = [
    ...others,
    ...proposals.flatMap(({ now, next }) =>
      Result.getOrElse(Result.map(next, Array.of), () => (now ? [now] : [])),
    ),
  ];
  const records = {
    Product: offers.map(({ product }) => product),
    Variant: offers.flatMap(({ variants }) => variants),
  };
  const lost = refusals(offers, records);
  if (!proposals.some(({ id, next }) => Result.isSuccess(next) && lost.has(id))) {
    return {
      wanted: Result.getOrThrow(Listing.state("Wanted", records)),
      problems: proposals.flatMap(({ item: { template }, next }) =>
        Result.isFailure(next)
          ? [{ odooId: template.id, name: template.name, reason: next.failure }]
          : [],
      ),
    };
  }

  return settle(
    proposals.map((proposal) => {
      const reason = lost.get(proposal.id);
      return Result.isSuccess(proposal.next) && reason !== undefined
        ? { ...proposal, next: Result.fail(reason) }
        : proposal;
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

/** The Operator owns the title and the status, and decides when a new Variant of a Published Product goes on sale. */
const keepingOperatorsPart = (
  now: Offer.Offer,
  { product, variants }: Offer.Offer,
  approved: HashSet.HashSet<VariantId>,
): Offer.Offer => {
  const accepted = HashSet.union(
    approved,
    HashSet.fromIterable(
      now.variants.filter(({ price }) => price !== "waiting").map(({ id }) => id),
    ),
  );
  return {
    product: Struct.assign(product, Struct.pick(now.product, ["title", "status"])),
    variants:
      now.product.status === "published"
        ? variants.map((variant) =>
            HashSet.has(accepted, variant.id)
              ? variant
              : Struct.assign(variant, { price: "waiting" as const }),
          )
        : variants,
  };
};

const keepingOrders = (
  now: Offer.Offer | undefined,
  offer: Offer.Offer,
  ordered: HashSet.HashSet<VariantId>,
): Result.Result<Offer.Offer, string> => {
  const stays = new Set(offer.variants.map(({ id }) => id));
  const open = now?.variants.find(({ id }) => HashSet.has(ordered, id) && !stays.has(id));
  return open
    ? Result.fail(
        `Odoo does not sell “${Offer.titleOf(open.choice)}” any more, but it is in an open Order. Ship the Order, then import again.`,
      )
    : Result.succeed(offer);
};

/** Out of the shop, and complete, so that it can come back. It gives up only the names that a sold Product claims. */
const retired = (
  { product, variants }: Offer.Offer,
  claimed: ReadonlySet<string>,
): Offer.Offer => ({
  product: Struct.omit(product, ["channel"]),
  variants: variants.map(({ sku, stock, barcode, ...variant }) => ({
    ...variant,
    ...(sku === undefined || claimed.has(sku) ? null : { sku }),
    ...(stock === undefined || claimed.has(stock) ? null : { stock }),
    ...(barcode === undefined || claimed.has(barcode) ? null : { barcode }),
  })),
});

const namesIn = (offers: ReadonlyArray<Offer.Offer>): ReadonlySet<string> =>
  new Set(
    offers.flatMap(({ variants }) =>
      variants.flatMap(({ sku, barcode }) => [sku, barcode].filter((name) => name !== undefined)),
    ),
  );

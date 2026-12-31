import { OdooBridge } from "@mze-store/odoo-bridge";
import type {
  CatalogBatch,
  CatalogItem,
  ReadCatalogBatchError,
  SourceRevision,
} from "@mze-store/odoo-bridge";
import { Array, Data, Effect, HashMap, HashSet, Option, Result, Stream } from "effect";
import * as History from "./history";
import { Listing, Variant } from "./listing";
import type { ListingChange, Listings, ProductId, Proposal, VariantId } from "./listing";
import * as Offer from "./offer";
import * as Relation from "./relation";
import * as Shop from "./shop";
import * as Wanted from "./wanted";

export class WrongCurrency extends Data.TaggedError("WrongCurrency")<{
  readonly odoo: string;
  readonly shop: string;
}> {
  override readonly message = `Odoo gives prices in ${this.odoo}, but the shop sells in ${this.shop}.`;
}

/** What an import did, or would do. */
export interface Report {
  readonly created: number;
  readonly updated: number;
  readonly unchanged: number;
  /** Odoo has them, but does not sell them, and the shop never had them. */
  readonly skipped: number;
  readonly problems: ReadonlyArray<Wanted.Problem>;
}

export interface Options {
  /** The proposals to approve, each as the Operator saw it. */
  readonly approved?: Iterable<readonly [VariantId, Proposal]>;
}

/** Everything that an import will do. It writes nothing. */
export const plan = Effect.fn("Import.plan")(function* ({ approved = [] }: Options = {}) {
  const { history, shop } = yield* Effect.all({ history: History.Service, shop: Shop.Service });
  const { items, live, ordered, mappings } = yield* Effect.all(
    {
      items: readOdoo(shop.currency),
      live: shop.read,
      ordered: shop.ordered,
      mappings: history.mappings,
    },
    { concurrency: "unbounded" },
  );
  const sold = yield* identify(items, mappings, live);
  const known = new Map(
    mappings.flatMap((mapping) =>
      mapping.kind === "product" ? [[mapping.odooKey, mapping.medusaId] as const] : [],
    ),
  );
  const { wanted, problems } = Wanted.from({
    live,
    sold,
    ordered,
    approved: new Map(approved),
    imported: HashSet.fromIterable(known.values()),
  });
  const change = Listing.diff(live, wanted);

  const touched = touchedBy(change);
  const created = HashMap.toValues(change.Product).filter(({ _tag }) => _tag === "Added").length;
  const failed = new Set(problems.map(({ odooId }) => odooId));
  const [inShop, others] = Array.partition(items, (item) => {
    const id = known.get(item.template.integrationKey);
    return id !== undefined && HashMap.has(live.Product, id)
      ? Result.succeed({ id, odooId: item.template.id })
      : Result.fail(item);
  });

  return {
    live,
    wanted,
    change,
    sold,
    report: {
      created,
      updated: touched.size - created,
      unchanged: inShop.filter(({ id, odooId }) => !touched.has(id) && !failed.has(odooId)).length,
      skipped: others.filter((item) => Offer.soldIn(item).length === 0).length,
      problems,
    } satisfies Report,
  };
});

/** Brings the shop in line with Odoo. After a stop there is nothing to clean: the next import finishes the work. */
export const run = Effect.fn("Import.run")(function* (options: Options = {}) {
  const { history, shop } = yield* Effect.all({ history: History.Service, shop: Shop.Service });
  const { live, wanted, change, sold, report } = yield* plan(options);
  if (Listing.isEmpty(change)) {
    return report;
  }

  yield* history.record({ change, mappings: newMappings(sold, change) });
  const refused = (yield* Listing.converge(live, wanted, shop.write)).flat();
  const problems = sold.flatMap(({ id, item: { template } }) =>
    refused
      .filter(({ product }) => product === id)
      .slice(0, 1)
      .map(({ reason }) => ({ odooId: template.id, name: template.name, reason })),
  );

  return { ...report, problems: [...report.problems, ...problems] };
});

/** A Product that changes in Odoo during the read shows up again on a later page. The last one counts. */
const readOdoo = Effect.fn("Import.readOdoo")(function* (currency: string) {
  const odoo = yield* OdooBridge.Service;
  const items = yield* Stream.paginate<
    SourceRevision | null,
    CatalogItem,
    ReadCatalogBatchError | WrongCurrency
  >(
    null,
    Effect.fnUntraced(function* (cursor) {
      const batch = yield* odoo.readCatalogBatch({ cursor });
      yield* sameCurrency(batch, currency);
      return [batch.items, Option.fromNullOr(batch.nextCursor)] as const;
    }),
  ).pipe(Stream.runCollect);

  return [...new Map(items.map((item) => [item.template.id, item])).values()];
});

const sameCurrency = ({ priceList }: CatalogBatch, shop: string) =>
  priceList.currency.toLowerCase() === shop
    ? Effect.void
    : Effect.fail(new WrongCurrency({ odoo: priceList.currency, shop }));

/**
 * Finds the Medusa records that stand for what Odoo sells.
 *
 * A mapping to a record that is gone counts for nothing: Medusa keeps the ID of
 * a deleted record, so the record that replaces it needs a new one.
 */
const identify = Effect.fnUntraced(function* (
  items: ReadonlyArray<CatalogItem>,
  mappings: ReadonlyArray<History.Mapping>,
  live: Listings<"Live">,
) {
  const { channel, nextProductId, nextVariantId } = yield* Shop.Service;
  const products = new Map<string, ProductId>();
  const variants = new Map<string, VariantId>();
  for (const mapping of mappings) {
    if (mapping.kind === "product" && HashMap.has(live.Product, mapping.medusaId)) {
      products.set(mapping.odooKey, mapping.medusaId);
    }
    if (mapping.kind === "variant" && HashMap.has(live.Variant, mapping.medusaId)) {
      variants.set(mapping.odooKey, mapping.medusaId);
    }
  }

  return yield* Effect.forEach(
    items.filter((item) => Offer.soldIn(item).length > 0),
    Effect.fnUntraced(function* (item) {
      return {
        item,
        channel,
        id: products.get(item.template.integrationKey) ?? (yield* nextProductId),
        variants: yield* Effect.forEach(
          Offer.soldIn(item),
          Effect.fnUntraced(function* (variant) {
            return { variant, id: variants.get(variant.integrationKey) ?? (yield* nextVariantId) };
          }),
        ),
      } satisfies Offer.Identified;
    }),
  );
});

const isNew = (edit: Option.Option<{ readonly _tag: string }>) =>
  Option.exists(edit, ({ _tag }) => _tag === "Added");

/** The new pairs of Odoo and Medusa records that this import makes. */
const newMappings = (
  sold: ReadonlyArray<Offer.Identified>,
  change: ListingChange,
): ReadonlyArray<History.Mapping> => {
  return sold.flatMap(({ item: { template }, id, variants }): ReadonlyArray<History.Mapping> => [
    ...(isNew(HashMap.get(change.Product, id))
      ? [
          {
            kind: "product" as const,
            medusaId: id,
            odooId: template.id,
            odooKey: template.integrationKey,
          },
        ]
      : []),
    ...variants
      .filter((variant) => isNew(HashMap.get(change.Variant, variant.id)))
      .map(({ id: medusaId, variant }) => ({
        kind: "variant" as const,
        medusaId,
        odooId: variant.id,
        odooKey: variant.integrationKey,
      })),
  ]);
};

const touchedBy = (change: ListingChange): ReadonlySet<ProductId> => {
  const productOf = Relation.Edit(Variant).match({
    Added: ({ after }) => after.product,
    Changed: ({ after }) => after.product,
    Removed: ({ before }) => before.product,
  });
  return new Set([
    ...HashMap.keys(change.Product),
    ...HashMap.toValues(change.Variant).map((edit) => productOf(edit)),
  ]);
};

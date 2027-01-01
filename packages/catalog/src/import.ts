import { OdooBridge } from "@mze-store/odoo-bridge";
import type {
  CatalogBatch,
  CatalogItem,
  ReadCatalogBatchError,
  SourceRevision,
} from "@mze-store/odoo-bridge";
import { Array, Data, Effect, HashMap, HashSet, Option, Result, Stream } from "effect";
import * as History from "./history";
import * as Lines from "./lines";
import { Listing } from "./listing";
import type { ListingChange, Listings, ProductId, Proposal, VariantId } from "./listing";
import * as Offer from "./offer";
import * as Shop from "./shop";
import * as Taxes from "./tax";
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
  /** The Products that wait to leave the shop, and now go. */
  readonly takenOut?: Iterable<ProductId>;
}

/** Everything that an import will do. It writes nothing. */
export const plan = Effect.fn("Import.plan")(function* ({
  approved = [],
  takenOut = [],
}: Options = {}) {
  const { history, shop } = yield* Effect.all({ history: History.Service, shop: Shop.Service });
  const { odoo, live, ordered, mappings } = yield* Effect.all(
    {
      odoo: readOdoo(shop.currency),
      live: shop.read,
      ordered: shop.ordered,
      mappings: history.mappings,
    },
    { concurrency: "unbounded" },
  );
  const { items, answer } = odoo;
  const rules = Taxes.rulesOf(shop.taxRegions, answer);
  const sold = yield* identify(items, mappings, live);
  const known = new Map(
    mappings.flatMap((mapping) =>
      mapping.kind === "product" ? [[mapping.odooKey, mapping.medusaId] as const] : [],
    ),
  );
  const { wanted, problems } = Wanted.from({
    live,
    sold,
    rules,
    ordered,
    approved: new Map(approved),
    takenOut: new Set(takenOut),
    imported: HashSet.fromIterable(known.values()),
  });
  const change = Listing.diff(live, wanted);

  const touched = Lines.productsOf(change);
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
    rules,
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
  const { live, wanted, change, sold, rules, report } = yield* plan(options);
  const { follow } = yield* Shop.Service;
  yield* follow(rules);

  return yield* apply({
    live,
    wanted,
    change,
    report,
    mappings: newMappings(sold, change),
    names: new Map(
      sold.map(({ id, item: { template } }) => [id, { odooId: template.id, name: template.name }]),
    ),
  });
});

/** Takes an import back. The next import brings the version of Odoo again. */
export const undo = Effect.fn("Import.undo")(function* (taken: ListingChange) {
  const { history, shop } = yield* Effect.all({ history: History.Service, shop: Shop.Service });
  const { live, ordered, mappings } = yield* Effect.all(
    { live: shop.read, ordered: shop.ordered, mappings: history.mappings },
    { concurrency: "unbounded" },
  );
  const renewed = new Map(
    yield* Effect.forEach(
      [...HashMap.keys(taken.Variant)].filter((id) => !HashMap.has(live.Variant, id)),
      (id) => Effect.map(shop.nextVariantId, (next) => [id, next] as const),
    ),
  );
  const odooIds = new Map(
    mappings.flatMap((mapping) =>
      mapping.kind === "product" ? [[mapping.medusaId, mapping.odooId] as const] : [],
    ),
  );
  const { wanted, problems } = Wanted.undo({ live, change: taken, ordered, odooIds, renewed });
  const change = Listing.diff(live, wanted);

  return yield* apply({
    live,
    wanted,
    change,
    report: {
      created: 0,
      updated: Lines.productsOf(change).size,
      unchanged: 0,
      skipped: 0,
      problems,
    },
    mappings: mappings.flatMap((mapping) => {
      const medusaId = mapping.kind === "variant" ? renewed.get(mapping.medusaId) : undefined;
      return medusaId !== undefined && HashMap.has(change.Variant, medusaId)
        ? [{ ...mapping, kind: "variant" as const, medusaId }]
        : [];
    }),
    names: new Map(
      HashMap.toValues(live.Product).map(({ id, title }) => [
        id,
        { odooId: odooIds.get(id) ?? 0, name: title },
      ]),
    ),
  });
});

interface Prepared {
  readonly live: Listings<"Live">;
  readonly wanted: Listings<"Wanted">;
  readonly change: ListingChange<"Live", "Wanted">;
  readonly report: Report;
  readonly mappings: ReadonlyArray<History.Mapping>;
  /** How a report calls each Product. */
  readonly names: ReadonlyMap<ProductId, Omit<Wanted.Problem, "reason">>;
}

/** Writes down what will happen, and then does it. */
const apply = Effect.fnUntraced(function* (prepared: Prepared) {
  const { live, wanted, change, report, mappings, names } = prepared;
  if (Listing.isEmpty(change)) {
    return report;
  }
  const { history, shop } = yield* Effect.all({ history: History.Service, shop: Shop.Service });

  yield* history.record({ change, mappings });
  const refused = (yield* Listing.converge(live, wanted, shop.write)).flat();
  // Medusa can refuse one Product in both steps. The first reason is the cause.
  const reasons = new Map(refused.toReversed().map(({ product, reason }) => [product, reason]));
  const problems = [...reasons].flatMap(([product, reason]) => {
    const name = names.get(product);
    return name === undefined ? [] : [{ ...name, reason }];
  });

  return { ...report, problems: [...report.problems, ...problems] };
});

/** A Product that changes in Odoo during the read shows up again on a later page. The last one counts. */
const readOdoo = Effect.fn("Import.readOdoo")(function* (currency: string) {
  const odoo = yield* OdooBridge.Service;
  const batches = yield* Stream.paginate<
    SourceRevision | null,
    CatalogBatch,
    ReadCatalogBatchError | WrongCurrency
  >(
    null,
    Effect.fnUntraced(function* (cursor) {
      const batch = yield* odoo.readCatalogBatch({ cursor });
      yield* sameCurrency(batch, currency);
      return [[batch], Option.fromNullOr(batch.nextCursor)] as const;
    }),
  ).pipe(Stream.runCollect);

  const items = batches.flatMap((batch) => batch.items);
  const latest = batches.at(-1);
  return {
    items: [...new Map(items.map((item) => [item.template.id, item])).values()],
    answer: {
      fiscalPositions: latest?.fiscalPositions ?? [],
      deliveryTaxes: latest?.deliveryTaxes ?? [],
    },
  };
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

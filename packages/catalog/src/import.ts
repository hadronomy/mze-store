import { OdooBridge } from "@mze-store/odoo-bridge";
import type {
  CatalogBatch,
  CatalogItem,
  OdooIntegrationKey,
  ReadCatalogBatchError,
  SourceRevision,
} from "@mze-store/odoo-bridge";
import { Array, Data, Effect, HashMap, Option, Result, Stream } from "effect";
import * as History from "./history";
import * as Information from "./information";
import type { ImageId } from "./information";
import * as Lines from "./lines";
import { Listing } from "./listing";
import type { ListingChange, Listings, ProductId, Proposal, VariantId } from "./listing";
import * as Offer from "./offer";
import * as Roles from "./roles";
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

/** What Odoo, the shop and the history say at one moment. */
const read = Effect.fn("Import.read")(function* () {
  const { history, shop } = yield* Effect.all({ history: History.Service, shop: Shop.Service });

  return yield* Effect.all(
    {
      odoo: readOdoo(shop.currency),
      live: shop.read,
      ordered: shop.ordered,
      mappings: history.mappings,
      roles: history.roles,
    },
    { concurrency: "unbounded" },
  );
});

const decide = Effect.fnUntraced(function* (
  { odoo, live, ordered, mappings, roles }: Effect.Success<ReturnType<typeof read>>,
  { approved = [], takenOut = [] }: Options,
  /** The Products with an image that nobody can use. */
  unseen: ReadonlyArray<Wanted.Problem> = [],
) {
  const shop = yield* Shop.Service;
  const { items, answer } = odoo;
  const book: Offer.Book = {
    rules: Taxes.rulesOf(shop.taxRegions, answer),
    supplierBrands: Information.brandsOf(answer),
  };
  const onSale = items.filter((item) => Offer.soldIn(item).length > 0);
  const unusable = new Map(unseen.map((problem) => [problem.odooId, problem]));
  const [parts, refused] = Array.partition(onSale, (item) => {
    const problem = unusable.get(item.template.id);
    return problem ? Result.fail(problem) : arrange(item, roles);
  });
  const sold = yield* identify(parts.flat(), mappings, live);
  const imported = odooIdsOf(mappings);
  const { wanted, problems } = Wanted.from({
    live,
    sold,
    refused,
    book,
    ordered,
    approved: new Map(approved),
    takenOut: new Set(takenOut),
    imported,
  });
  const change = Listing.diff(live, wanted);

  // Only what an Operator can see. New words of Odoo below their own ones are not news.
  const touched = new Set(Lines.of(change).map(({ product }) => product));
  const created = HashMap.toValues(change.Product).filter(({ _tag }) => _tag === "Added").length;
  const failed = new Set(problems.map(({ odooId }) => odooId));
  const inShop = new Map([...imported].filter(([id]) => HashMap.has(live.Product, id)));
  const wasInShop = new Set(inShop.values());

  return {
    live,
    wanted,
    change,
    sold,
    common: {
      delivery: book.rules.delivery,
      untaxed: book.rules.untaxed,
      supplierBrands: [...book.supplierBrands.values()],
    } satisfies Shop.Common,
    seen: onSale.map((item): History.Seen => ({
      odooKey: item.template.integrationKey,
      odooId: item.template.id,
      facts: Offer.factsOf(item),
    })),
    report: {
      created,
      updated: touched.size - created,
      unchanged: [...inShop].filter(([id, odooId]) => !touched.has(id) && !failed.has(odooId))
        .length,
      skipped: items.filter(
        (item) => Offer.soldIn(item).length === 0 && !wasInShop.has(item.template.id),
      ).length,
      problems,
    } satisfies Report,
  };
});

/** Everything that an import will do. It writes nothing. */
export const plan = Effect.fn("Import.plan")(function* (options: Options = {}) {
  return yield* decide(yield* read(), options);
});

/** Brings the shop in line with Odoo. After a stop there is nothing to clean: the next import finishes the work. */
export const run = Effect.fn("Import.run")(function* (options: Options = {}) {
  const found = yield* read();
  const unseen = yield* bringPictures(found.odoo.items);
  const { live, wanted, change, sold, common, seen, report } = yield* decide(
    found,
    options,
    unseen,
  );
  const { history, shop } = yield* Effect.all({ history: History.Service, shop: Shop.Service });
  yield* history.remember(seen);
  yield* shop.follow(common);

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
  const odooIds = odooIdsOf(mappings);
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
      supplierBrands: latest?.supplierBrands ?? [],
    },
  };
});

const PARALLEL_PICTURES = 3;
/** What every browser shows. An SVG can carry a script, so it is not one of them. */
const PICTURE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** Nobody can use this image, and the other Products go on. */
class UnusablePicture extends Data.TaggedError("UnusablePicture")<{ readonly reason: string }> {}

/**
 * Gets every image that the shop does not have yet, and gives back the Products
 * with one that nobody can use. It fails only when Odoo does not answer.
 */
const bringPictures = Effect.fn("Import.bringPictures")(function* (
  items: ReadonlyArray<CatalogItem>,
) {
  const { odoo, shop } = yield* Effect.all({ odoo: OdooBridge.Service, shop: Shop.Service });
  const kept = yield* shop.pictures;
  const missing = Map.groupBy(
    items.flatMap((item) =>
      [...Offer.picturesOf(item)].flatMap(([id, key]) => (kept.has(id) ? [] : [{ id, key, item }])),
    ),
    ({ id }) => id,
  );

  const bring = Effect.fnUntraced(function* (id: ImageId, key: OdooIntegrationKey) {
    const picture = yield* odoo.readImage(key).pipe(
      Effect.catchIf(
        ({ isRetryable }) => !isRetryable,
        ({ message }) => new UnusablePicture({ reason: message }),
      ),
    );
    if (picture.checksum !== id) {
      return yield* new UnusablePicture({
        reason: "Its image changed during the import. Import again.",
      });
    }
    if (!PICTURE_TYPES.has(picture.mimeType)) {
      return yield* new UnusablePicture({
        reason: `Its image is “${picture.mimeType}”. Use a JPEG, a PNG, a WebP or a GIF.`,
      });
    }
    return yield* shop
      .keepPicture(picture)
      .pipe(
        Effect.catchTag(
          "ShopFailed",
          ({ message }) =>
            new UnusablePicture({ reason: `The shop cannot keep its image: ${message}` }),
        ),
      );
  });

  const problems = yield* Effect.forEach(
    missing,
    ([id, [first, ...others]]) =>
      first === undefined
        ? Effect.succeed([])
        : bring(id, first.key).pipe(
            Effect.as([]),
            Effect.catchTag("UnusablePicture", ({ reason }) =>
              Effect.succeed(
                [first, ...others].map(({ item: { template } }) => ({
                  odooId: template.id,
                  name: template.name,
                  reason,
                })),
              ),
            ),
          ),
    { concurrency: PARALLEL_PICTURES },
  );
  return problems.flat();
});

const sameCurrency = ({ priceList }: CatalogBatch, shop: string) =>
  priceList.currency.toLowerCase() === shop
    ? Effect.void
    : Effect.fail(new WrongCurrency({ odoo: priceList.currency, shop }));

/** One part of an Odoo Product, before anybody knows its Medusa records. */
type Arranged = Pick<Offer.Identified, "item" | "part">;

const arrange = (
  item: CatalogItem,
  roles: ReadonlyMap<string, Roles.Roles>,
): Result.Result<ReadonlyArray<Arranged>, Wanted.Problem> => {
  const { id: odooId, name, integrationKey } = item.template;

  return Roles.arrange(Offer.factsOf(item), roles.get(integrationKey) ?? {}).pipe(
    Result.mapBoth({
      onSuccess: (parts) => parts.map((part) => ({ item, part })),
      onFailure: (reason) => ({ odooId, name, reason }),
    }),
  );
};

const odooIdsOf = (mappings: ReadonlyArray<History.Mapping>): ReadonlyMap<ProductId, number> =>
  new Map(
    mappings.flatMap((mapping) =>
      mapping.kind === "product" ? [[mapping.medusaId, mapping.odooId] as const] : [],
    ),
  );

/** The same Odoo record has another Medusa record in each part of its Product. */
const identityOf = (odooKey: string, part: string) => `${odooKey}/${part}`;

/**
 * Finds the Medusa records that stand for what Odoo sells.
 *
 * A mapping to a record that is gone counts for nothing: Medusa keeps the ID of
 * a deleted record, so the record that replaces it needs a new one.
 */
const identify = Effect.fnUntraced(function* (
  parts: ReadonlyArray<Arranged>,
  mappings: ReadonlyArray<History.Mapping>,
  live: Listings<"Live">,
) {
  const { channel, nextProductId, nextVariantId } = yield* Shop.Service;
  const products = new Map<string, ProductId>();
  const variants = new Map<string, VariantId>();
  for (const mapping of mappings) {
    const identity = identityOf(mapping.odooKey, mapping.part);
    if (mapping.kind === "product" && HashMap.has(live.Product, mapping.medusaId)) {
      products.set(identity, mapping.medusaId);
    }
    if (mapping.kind === "variant" && HashMap.has(live.Variant, mapping.medusaId)) {
      variants.set(identity, mapping.medusaId);
    }
  }

  return yield* Effect.forEach(
    parts,
    Effect.fnUntraced(function* ({ item, part }) {
      const sold = Offer.soldIn(item);
      return {
        item,
        part,
        channel,
        id:
          products.get(identityOf(item.template.integrationKey, part.key)) ??
          (yield* nextProductId),
        variants: yield* Effect.forEach(
          part.variants.flatMap(({ index, choice }) => {
            const variant = sold[index];
            return variant ? [{ variant, choice }] : [];
          }),
          Effect.fnUntraced(function* ({ variant, choice }) {
            const known = variants.get(identityOf(variant.integrationKey, part.key));
            return { variant, choice, id: known ?? (yield* nextVariantId) };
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
): ReadonlyArray<History.Mapping> =>
  sold.flatMap(({ item: { template }, part, id, variants }): ReadonlyArray<History.Mapping> => [
    ...(isNew(HashMap.get(change.Product, id))
      ? [
          {
            kind: "product" as const,
            medusaId: id,
            odooId: template.id,
            odooKey: template.integrationKey,
            part: part.key,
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
        part: part.key,
      })),
  ]);

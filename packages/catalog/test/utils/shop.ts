import {
  decodeCatalogBatch,
  ODOO_IMAGE_CONTRACT_VERSION,
  OdooBridge,
} from "@mze-store/odoo-bridge";
import type { CatalogBatchEncoded, CatalogItem, Image } from "@mze-store/odoo-bridge";
import { Effect, HashMap, HashSet, Layer, Ref } from "effect";
import * as History from "~/history";
import { ImageId } from "~/information";
import { Listing, ProductId, SalesChannelId, VariantId } from "~/listing";
import type { ListingChange } from "~/listing";
import type * as Relation from "~/relation";
import type { Roles } from "~/roles";
import * as Shop from "~/shop";
import { Place } from "~/tax";
import { brandKey, EMPTY_BATCH } from "./odoo";

/** Odoo, the shop and the history, in memory. The shop refuses a taken name at every row. */
export const makeWorld = Effect.gen(function* () {
  const store = yield* Listing.memory;
  const items = yield* Ref.make<ReadonlyArray<CatalogItem>>([]);
  const answer = yield* Ref.make<Partial<CatalogBatchEncoded>>({
    supplier_brands: [
      { integration_key: brandKey(1), name: "Florsol" },
      { integration_key: brandKey(2), name: "Luna" },
    ],
  });
  const followed = yield* Ref.make<Shop.Common | undefined>(undefined);
  const changes = yield* Ref.make<ReadonlyArray<ListingChange>>([]);
  const mappings = yield* Ref.make<ReadonlyMap<string, History.Mapping>>(new Map());
  const roles = yield* Ref.make<ReadonlyMap<string, Roles>>(new Map());
  const seen = yield* Ref.make<ReadonlyArray<History.Seen>>([]);
  const pictures = yield* Ref.make<ReadonlySet<ImageId>>(new Set());
  /** An image by its checksum. A test can make Odoo give another one. */
  const gives = yield* Ref.make((checksum: string): Partial<Image> => ({ checksum }));
  const ordered = yield* Ref.make(HashSet.empty<VariantId>());
  const writesLeft = yield* Ref.make(Number.POSITIVE_INFINITY);
  const count = yield* Ref.make(0);
  const next = Ref.updateAndGet(count, (n) => n + 1);

  const write = Effect.fnUntraced(function* (step: Relation.Step<typeof Listing.models>) {
    if ((yield* Ref.getAndUpdate(writesLeft, (n) => n - 1)) <= 0) {
      return yield* new Shop.ShopFailed({ message: "The process stopped." });
    }
    yield* store
      .write(step)
      .pipe(Effect.mapError(({ message }) => new Shop.ShopFailed({ message })));
    return [];
  });
  const layer = Layer.mergeAll(
    Layer.succeed(Shop.Service, {
      channel: SalesChannelId.make("web"),
      currency: "eur",
      read: store.read.pipe(Effect.orDie),
      write,
      taxRegions: [
        { place: Place.make("es"), provinces: ["es-m", "es-pm", "es-ce"] },
        { place: Place.make("es-gc"), provinces: ["es-gc"] },
        { place: Place.make("es-tf"), provinces: ["es-tf"] },
      ],
      follow: (common) => Ref.set(followed, common),
      pictures: Ref.get(pictures),
      keepPicture: ({ checksum }) =>
        Ref.update(pictures, (kept) => new Set([...kept, ImageId.make(checksum)])),
      ordered: Ref.get(ordered),
      nextProductId: Effect.map(next, (n) => ProductId.make(`prod_${n}`)),
      nextVariantId: Effect.map(next, (n) => VariantId.make(`variant_${n}`)),
    }),
    Layer.succeed(History.Service, {
      mappings: Effect.map(Ref.get(mappings), (all) => [...all.values()]),
      roles: Ref.get(roles),
      remember: (fresh) => Ref.set(seen, fresh),
      record: ({ change, mappings: fresh }) =>
        Effect.andThen(
          Ref.update(changes, (all) => [...all, change]),
          Ref.update(
            mappings,
            (all) =>
              new Map([
                ...all,
                ...fresh.map((mapping) => [`${mapping.odooKey}/${mapping.part}`, mapping] as const),
              ]),
          ),
        ),
    }),
    Layer.succeed(OdooBridge.Service, {
      checkContract: () => Effect.die("not used"),
      readImage: Effect.fnUntraced(function* (key) {
        const owner = (yield* Ref.get(items))
          .flatMap(({ template, variants }) => [template, ...variants])
          .find(({ integrationKey }) => integrationKey === key);
        return {
          checksum: "",
          content: new Uint8Array(),
          contractVersion: ODOO_IMAGE_CONTRACT_VERSION,
          mimeType: "image/png",
          ...(yield* Ref.get(gives))(owner?.image ?? ""),
        };
      }),
      readInvoices: () => Effect.die("not used"),
      readStock: () => Effect.die("not used"),
      send: () => Effect.die("not used"),
      // Two pages, so that every import also turns a page.
      readCatalogBatch: (input) =>
        Effect.map(Effect.all([Ref.get(items), Ref.get(answer)]), ([all, says]) => {
          const half = Math.ceil(all.length / 2);
          const isFirst = !input?.cursor;
          return {
            ...decodeCatalogBatch({ ...EMPTY_BATCH, ...says }),
            items: isFirst ? all.slice(0, half) : all.slice(half),
            nextCursor: isFirst ? (all[0]?.sourceRevision ?? null) : null,
          };
        }),
    }),
  );

  /** The shop as an Operator sees it: SKU to price, by Product title. “10, 7?” is a price of 10 and a proposal of 7, and “Aloe?” waits to leave. */
  const shelf = Effect.map(store.read, ({ Product, Variant }) =>
    Object.fromEntries(
      HashMap.toValues(Product).map(({ id, title, channel, proposal }) => [
        channel ? `${title}${proposal ? "?" : ""}` : `(${title})`,
        Object.fromEntries(
          HashMap.toValues(Variant)
            .filter(({ product }) => product === id)
            .map(({ sku, price, proposal }) => [
              sku ?? "-",
              proposal === undefined
                ? (price ?? null)
                : [price, `${proposal}?`].filter((shown) => shown !== undefined).join(", "),
            ]),
        ),
      ]),
    ),
  );

  return {
    layer,
    store,
    items,
    answer,
    followed,
    changes,
    roles,
    seen,
    pictures,
    gives,
    ordered,
    writesLeft,
    shelf,
  };
});

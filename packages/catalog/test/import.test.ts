import { describe, expect, it } from "@effect/vitest";
import { Effect, Equal, HashMap, HashSet, Ref, Result, Schema } from "effect";
import * as Import from "~/import";
import { Listing, Product, ProductId, SalesChannelId, Sku, Variant, VariantId } from "~/listing";
import * as Offer from "~/offer";
import { itemOf } from "./utils/odoo";
import type { ProductSketch } from "./utils/odoo";
import { makeWorld } from "./utils/shop";

const world = Effect.gen(function* () {
  const all = yield* makeWorld;
  const approve = (...approved: ReadonlyArray<VariantId>) =>
    Import.run({ approved }).pipe(Effect.provide(all.layer));
  const importFrom = (...products: ReadonlyArray<ProductSketch>) =>
    Effect.andThen(Ref.set(all.items, products.map(itemOf)), approve());
  /** What an Operator does in the admin panel. */
  const publish = Effect.fnUntraced(function* (title: string) {
    const live = yield* all.store.read;
    const found = HashMap.toValues(live.Product).find((product) => product.title === title)!;
    yield* all.store.write({
      remove: { Product: [], Variant: [] },
      put: { Product: [{ ...found, status: "published", title: `${title}!` }], Variant: [] },
      next: live,
    } as never);
  });

  return { ...all, importFrom, approve, publish };
});

describe("Import", () => {
  it.effect("puts what Odoo sells in the shop, and the second time does nothing", () =>
    Effect.gen(function* () {
      const { importFrom, shelf, changes } = yield* world;
      const catalog = [
        { id: 1, variants: [{ id: 10 }] },
        { id: 2, sold: false, variants: [{ id: 20 }] },
      ] as const;

      expect(yield* importFrom(...catalog)).toEqual({
        created: 1,
        updated: 0,
        unchanged: 0,
        skipped: 1,
        problems: [],
      });
      expect(yield* shelf).toEqual({ "Product 1": { "SKU-10": 10 } });
      expect(yield* importFrom(...catalog)).toEqual({
        created: 0,
        updated: 0,
        unchanged: 1,
        skipped: 1,
        problems: [],
      });
      expect(yield* Ref.get(changes)).toHaveLength(1);
    }),
  );

  it.effect("moves SKUs in a ring through three Products", () =>
    Effect.gen(function* () {
      const { importFrom, shelf } = yield* world;
      const ring = (a: string, b: string, c: string) =>
        importFrom(
          { id: 1, variants: [{ id: 10, sku: a }] },
          { id: 2, variants: [{ id: 20, sku: b }] },
          { id: 3, variants: [{ id: 30, sku: c }] },
        );
      yield* ring("A", "B", "C");

      expect(yield* ring("B", "C", "A")).toMatchObject({ updated: 3, problems: [] });
      expect(yield* shelf).toEqual({
        "Product 1": { B: 10 },
        "Product 2": { C: 10 },
        "Product 3": { A: 10 },
      });
    }),
  );

  it.effect(
    "refuses two Products that want one SKU, keeps what they had, and imports the rest",
    () =>
      Effect.gen(function* () {
        const { importFrom, shelf } = yield* world;
        yield* importFrom(
          { id: 1, variants: [{ id: 10, sku: "A" }] },
          { id: 3, variants: [{ id: 30 }] },
        );

        const report = yield* importFrom(
          { id: 1, variants: [{ id: 10, sku: "B", price: "12.00" }] },
          { id: 2, variants: [{ id: 20, sku: "B" }] },
          { id: 3, variants: [{ id: 30, price: "11.00" }] },
        );

        expect(report).toMatchObject({
          created: 0,
          updated: 1,
          problems: [
            { odooId: 1, reason: "The SKU “B” is also on “Product 2”." },
            { odooId: 2, reason: "The SKU “B” is also on “Product 1”." },
          ],
        });
        expect(yield* shelf).toEqual({ "Product 1": { A: 10 }, "Product 3": { "SKU-30": 11 } });
      }),
  );

  it.effect("refuses a Product whose new SKU is still on a Product that could not change", () =>
    Effect.gen(function* () {
      const { importFrom, shelf } = yield* world;
      yield* importFrom(
        { id: 1, variants: [{ id: 10, sku: "A" }] },
        { id: 2, variants: [{ id: 20, sku: "B" }] },
      );

      // Product 1 has two Variants alike, so it keeps “A”, and Product 2 cannot have it.
      const report = yield* importFrom(
        { id: 1, variants: [{ id: 10, sku: "C" }, { id: 11 }] },
        { id: 2, variants: [{ id: 20, sku: "A" }] },
      );

      expect(report.problems.map(({ odooId }) => odooId)).toEqual([1, 2]);
      expect(yield* shelf).toEqual({ "Product 1": { A: 10 }, "Product 2": { B: 10 } });
    }),
  );

  it.effect(
    "takes a Product out of the shop when Odoo archives or deletes it, and brings it back as it was",
    () =>
      Effect.gen(function* () {
        const { importFrom, shelf, store } = yield* world;
        const product = { id: 1, variants: [{ id: 10 }] } as const;
        yield* importFrom(product);
        const before = yield* store.read;

        yield* importFrom({ ...product, sold: false });
        expect(yield* shelf).toEqual({ "(Product 1)": { "SKU-10": 10 } });
        yield* importFrom();
        expect(yield* shelf).toEqual({ "(Product 1)": { "SKU-10": 10 } });

        yield* importFrom(product);
        expect(Equal.equals(yield* store.read, before)).toBe(true);
      }),
  );

  it.effect("gives the SKU of a retired Product to the Product that sells it now", () =>
    Effect.gen(function* () {
      const { importFrom, shelf } = yield* world;
      yield* importFrom({ id: 1, variants: [{ id: 10, sku: "A" }] });

      expect(yield* importFrom({ id: 2, variants: [{ id: 20, sku: "A" }] })).toMatchObject({
        created: 1,
        problems: [],
      });
      expect(yield* shelf).toEqual({ "(Product 1)": { "-": 10 }, "Product 2": { A: 10 } });
    }),
  );

  it.effect("removes a Variant that Odoo stops selling, but not while it is in an open Order", () =>
    Effect.gen(function* () {
      const { importFrom, shelf, store, ordered } = yield* world;
      const small = { id: 10, values: { Size: "250 ml" } };
      const large = { id: 11, values: { Size: "500 ml" } };
      yield* importFrom({ id: 1, variants: [small, large] });
      const open = HashMap.toValues((yield* store.read).Variant).find(
        ({ sku }) => sku === "SKU-11",
      )!.id;

      yield* Ref.set(ordered, HashSet.make(open));
      const refused = yield* importFrom({ id: 1, variants: [small, { ...large, sold: false }] });
      expect(refused.problems).toMatchObject([
        {
          odooId: 1,
          reason: expect.stringContaining("“500 ml” any more, but it is in an open Order"),
        },
      ]);
      expect(yield* shelf).toEqual({ "Product 1": { "SKU-10": 10, "SKU-11": 10 } });

      yield* Ref.set(ordered, HashSet.empty());
      yield* importFrom({ id: 1, variants: [small, { ...large, sold: false }] });
      expect(yield* shelf).toEqual({ "Product 1": { "SKU-10": 10 } });
    }),
  );

  it.effect("keeps the Operator's title, and lets a new Variant of a Published Product wait", () =>
    Effect.gen(function* () {
      const { importFrom, approve, shelf, store, publish } = yield* world;
      const small = { id: 10, values: { Size: "250 ml" } };
      yield* importFrom({ id: 1, variants: [small] });
      yield* publish("Product 1");

      const both = {
        id: 1,
        name: "New name in Odoo",
        variants: [
          { ...small, price: "12.00" },
          { id: 11, values: { Size: "500 ml" } },
        ],
      } as const;
      yield* importFrom(both);
      expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": 12, "SKU-11": "waiting" } });
      expect(yield* importFrom(both)).toMatchObject({ unchanged: 1 });

      const waiting = HashMap.toValues((yield* store.read).Variant).find(
        ({ price }) => price === "waiting",
      )!;
      expect(yield* approve(waiting.id)).toMatchObject({ updated: 1 });
      expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": 12, "SKU-11": 10 } });
      expect(yield* importFrom(both)).toMatchObject({ unchanged: 1 });
    }),
  );

  it.effect("sells a Variant again when its price comes back from zero", () =>
    Effect.gen(function* () {
      const { importFrom, shelf, publish } = yield* world;
      const priced = (price: string) => importFrom({ id: 1, variants: [{ id: 10, price }] });
      yield* priced("10.00");
      yield* publish("Product 1");

      yield* priced("0.00");
      expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": null } });
      yield* priced("12.00");
      expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": 12 } });
    }),
  );

  it.effect("leaves a Product alone that an Operator made by hand", () =>
    Effect.gen(function* () {
      const { importFrom, shelf, store } = yield* world;
      const product = Product.make({
        id: ProductId.make("by-hand"),
        title: "By hand",
        status: "published",
        channel: SalesChannelId.make("web"),
        options: { Form: ["Default"] },
      });
      const variant = Variant.make({
        id: VariantId.make("by-hand"),
        product: product.id,
        choice: { Form: "Default" },
        sku: Sku.make("MINE"),
      });
      const byHand = Result.getOrThrow(
        Listing.state("Wanted", { Product: [product], Variant: [variant] }),
      );
      yield* Listing.converge(yield* store.read, byHand, store.write);

      const report = yield* importFrom(
        { id: 1, variants: [{ id: 10 }] },
        { id: 2, variants: [{ id: 20, sku: "MINE" }] },
      );

      expect(report.problems).toMatchObject([
        { odooId: 2, reason: "The SKU “MINE” is also on “By hand”." },
      ]);
      expect(yield* shelf).toEqual({ "By hand": { MINE: null }, "Product 1": { "SKU-10": 10 } });
    }),
  );

  it("sells a Variant only while Odoo has it and its Product active and for sale", () => {
    const item = itemOf({ id: 1, variants: [{ id: 10 }] });
    const [variant] = item.variants;
    expect(Offer.soldIn(item)).toEqual([variant]);

    for (const off of [{ active: false }, { saleOk: false }]) {
      expect(Offer.soldIn({ ...item, template: { ...item.template, ...off } })).toEqual([]);
      expect(Offer.soldIn({ ...item, variants: [{ ...variant, ...off }] })).toEqual([]);
    }
  });

  it.effect("remembers every price", () =>
    Effect.gen(function* () {
      const { importFrom, changes } = yield* world;
      for (const price of ["10.00", "11.00", "12.00"]) {
        yield* importFrom({ id: 1, variants: [{ id: 10, price }] });
      }

      const nothing = Result.getOrThrow(Listing.state("Any", {}));
      const history = (yield* Ref.get(changes)).map((_, index, all) =>
        all.slice(0, index + 1).reduce(Listing.patch, nothing),
      );
      expect(
        history.map(({ Variant }) => HashMap.toValues(Variant).map(({ price }) => price)),
      ).toEqual([[10], [11], [12]]);
    }),
  );
});

const Sketch = Schema.Struct({
  sold: Schema.Boolean,
  variants: Schema.Array(
    Schema.Struct({
      slot: Schema.Literals([0, 1, 2]),
      sku: Schema.NullOr(Schema.Literals(["A", "B", "C", "D", "E"])),
      barcode: Schema.NullOr(Schema.Literals(["1", "2", "3"])),
      price: Schema.Literals(["0.00", "5.00", "8.45"]),
      sold: Schema.Boolean,
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(3)),
});
const Catalog = Schema.Struct({
  1: Sketch,
  2: Sketch,
  3: Sketch,
  stopAfter: Schema.Literals([0, 1, 9]),
});
const History = Schema.Array(Catalog).check(Schema.isMinLength(1), Schema.isMaxLength(5));

const productsOf = (catalog: typeof Catalog.Type): ReadonlyArray<ProductSketch> =>
  ([1, 2, 3] as const).map((id) => {
    const { sold, variants } = catalog[id];
    const slots = [...new Map(variants.map((variant) => [variant.slot, variant])).values()];
    return {
      id,
      sold,
      variants: slots.map(({ slot, ...variant }) => ({
        ...variant,
        id: id * 10 + slot,
        values: { Size: `size ${slot}` },
      })) as never,
    };
  });

const bySize = (one: ReadonlyArray<unknown>, other: ReadonlyArray<unknown>) =>
  String(one[0]).localeCompare(String(other[0]));

let checked = 0;
it.effect.prop(
  "whatever happened before, one complete import makes the shop agree with Odoo",
  [History],
  ([history]) =>
    Effect.gen(function* () {
      const { importFrom, store, writesLeft } = yield* world;
      for (const catalog of history) {
        yield* Ref.set(writesLeft, catalog.stopAfter);
        yield* Effect.exit(importFrom(...productsOf(catalog)));
      }
      yield* Ref.set(writesLeft, Number.POSITIVE_INFINITY);
      const last = productsOf(history.at(-1)!);
      const { problems } = yield* importFrom(...last);

      const refused = new Set(problems.map(({ odooId }) => odooId));
      const live = yield* store.read;
      const rowsOf = (id: number) => {
        const product = HashMap.toValues(live.Product).find(
          ({ title }) => title === `Product ${id}`,
        )!;
        return HashMap.toValues(live.Variant)
          .filter((variant) => variant.product === product.id)
          .map(({ choice, sku, stock, barcode, price }) => [
            choice["Size"],
            sku,
            stock,
            barcode,
            price,
          ])
          .sort(bySize);
      };
      const names = last
        .filter(({ sold }) => sold)
        .flatMap(({ variants }) => variants.filter(({ sold }) => sold));
      const isDistinct = (all: ReadonlyArray<unknown>) => new Set(all).size === all.length;
      if (
        isDistinct(names.flatMap(({ sku }) => sku ?? [])) &&
        isDistinct(names.flatMap(({ barcode }) => barcode ?? []))
      ) {
        expect(problems).toEqual([]);
      }
      for (const { id, sold, variants } of last) {
        const selling = sold ? variants.filter((variant) => variant.sold) : [];
        if (refused.has(id) || selling.length === 0) {
          continue;
        }
        checked += 1;
        expect(rowsOf(id)).toEqual(
          selling
            .map(({ values, sku, barcode, price }) => [
              values!["Size"],
              sku ?? undefined,
              sku ?? undefined,
              barcode ?? undefined,
              Number(price) || undefined,
            ])
            .sort(bySize),
        );
      }
      expect(yield* importFrom(...last)).toMatchObject({ created: 0, updated: 0 });
    }),
  { arbitrary: { runs: 1500 }, timeout: 30_000 },
);
it("checks enough Products", () => {
  expect(checked).toBeGreaterThan(1000);
});

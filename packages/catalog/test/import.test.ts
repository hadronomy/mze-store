import { describe, expect, it } from "@effect/vitest";
import { Effect, Equal, HashMap, HashSet, Option, Ref, Result, Schema } from "effect";
import * as Import from "~/import";
import * as Information from "~/information";
import * as Lines from "~/lines";
import { Listing, Product, ProductId, SalesChannelId, Sku, Variant, VariantId } from "~/listing";
import type { Listings, Proposal } from "~/listing";
import * as Offer from "~/offer";
import { brandKey, CANARY, IGIC, PENINSULA, itemOf, rolesOf, taxed } from "./utils/odoo";
import type { ProductSketch } from "./utils/odoo";
import { makeWorld } from "./utils/shop";

const world = Effect.gen(function* () {
  const all = yield* makeWorld;
  const approve = (...approved: ReadonlyArray<readonly [VariantId, Proposal]>) =>
    Import.run({ approved }).pipe(Effect.provide(all.layer));
  const takeOut = (...takenOut: ReadonlyArray<ProductId>) =>
    Import.run({ takenOut }).pipe(Effect.provide(all.layer));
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

  /** The same on every Product. `undefined` takes a field away. */
  const write = Effect.fnUntraced(function* (own: {
    readonly title?: string;
    readonly text?: string | undefined;
    readonly supplierBrand?: Information.SupplierBrand | undefined;
    readonly images?: Information.Information["images"];
  }) {
    const live = yield* all.store.read;
    const Product = HashMap.toValues(live.Product).map(
      (product) =>
        Object.fromEntries(
          Object.entries({ ...product, ...own }).filter(([, value]) => value !== undefined),
        ) as never,
    );
    yield* all.store.write({
      remove: { Product: [], Variant: [] },
      put: { Product, Variant: [] },
      next: live,
    } as never);
  });

  const decide = (...roles: ReadonlyArray<ReturnType<typeof rolesOf>>) =>
    Ref.set(all.roles, new Map(roles));

  /** What waits for an Operator, as the admin panel shows it. */
  const proposals = Effect.map(all.store.read, ({ Variant }) =>
    HashMap.toValues(Variant).flatMap(({ id, proposal }) =>
      proposal === undefined ? [] : [[id, proposal] as const],
    ),
  );

  /** The lines of the latest change, one text for each. */
  const log = Effect.gen(function* () {
    const live = yield* all.store.read;
    const change = (yield* Ref.get(all.changes)).at(-1)!;
    return Lines.of(change).flatMap(({ product, lines }) =>
      lines.map(({ kind, variant, before, after, waits }) =>
        [
          Option.getOrThrow(HashMap.get(live.Product, product)).title,
          variant?.title,
          kind,
          before,
          "→",
          after,
          waits && "waits",
        ]
          .filter((part) => part !== undefined)
          .join(" "),
      ),
    );
  });
  const undo = Effect.flatMap(Ref.get(all.changes), (changes) => Import.undo(changes.at(-1)!)).pipe(
    Effect.provide(all.layer),
  );

  return { ...all, importFrom, approve, takeOut, proposals, publish, write, decide, log, undo };
});

describe("Information", () => {
  const product = (said: Partial<ProductSketch>) => ({
    id: 1,
    variants: [{ id: 10 }] as const,
    ...said,
  });
  const brands = (florsol = "Florsol") => ({
    supplier_brands: [
      { integration_key: brandKey(1), name: florsol },
      { integration_key: brandKey(2), name: "Luna" },
    ],
  });
  const shown = ({ store }: Effect.Success<typeof world>) =>
    Effect.map(store.read, ({ Product }) =>
      HashMap.toValues(Product).map(({ title, text, supplierBrand }) => [
        title,
        text,
        supplierBrand?.name,
      ]),
    );
  const luna = { id: Information.SupplierBrandId.make(`sbrand_${brandKey(2)}`), name: "Luna" };

  it.effect("follows Odoo, and says so in the log", () =>
    Effect.gen(function* () {
      const all = yield* world;
      yield* all.importFrom(product({ name: "Aloe", description: "Soft.", brand: 1 }));
      expect(yield* shown(all)).toEqual([["Aloe", "Soft.", "Florsol"]]);

      yield* all.importFrom(product({ name: "Aloe vera", description: " ", brand: 2 }));
      expect(yield* shown(all)).toEqual([["Aloe vera", undefined, "Luna"]]);
      expect(yield* all.log).toEqual([
        "Aloe vera title Aloe → Aloe vera",
        "Aloe vera text →",
        "Aloe vera Supplier Brand Florsol → Luna",
      ]);

      yield* all.undo;
      expect(yield* shown(all)).toEqual([["Aloe", "Soft.", "Florsol"]]);
    }),
  );

  it.effect("keeps what an Operator wrote, until Odoo says the same", () =>
    Effect.gen(function* () {
      const all = yield* world;
      yield* all.importFrom(product({ name: "Aloe", description: "Soft.", brand: 1 }));
      yield* all.write({ title: "My aloe", supplierBrand: luna });

      const report = yield* all.importFrom(
        product({ name: "ALOE", description: "New.", brand: 1 }),
      );
      expect(report).toMatchObject({ updated: 1 });
      expect(yield* shown(all)).toEqual([["My aloe", "New.", "Luna"]]);

      // Only Odoo has other words, so an Operator has nothing to read.
      expect(
        yield* all.importFrom(product({ name: "ALOE 1", description: "New.", brand: 1 })),
      ).toMatchObject({ updated: 0, unchanged: 1 });

      yield* all.importFrom(product({ name: "My aloe", description: "New.", brand: 2 }));
      yield* all.importFrom(product({ name: "Aloe", description: "New.", brand: 1 }));
      expect(yield* shown(all)).toEqual([["Aloe", "New.", "Florsol"]]);
    }),
  );

  it.effect("leaves a text empty that an Operator took away", () =>
    Effect.gen(function* () {
      const all = yield* world;
      yield* all.importFrom(product({ name: "Aloe", description: "Soft." }));
      yield* all.write({ text: undefined });
      yield* all.importFrom(product({ name: "Aloe", description: "Softer." }));

      expect(yield* shown(all)).toEqual([["Aloe", undefined, undefined]]);
    }),
  );

  it.effect("gives a brand its new name everywhere", () =>
    Effect.gen(function* () {
      const all = yield* world;
      yield* all.importFrom(product({ brand: 1 }));
      yield* Ref.set(all.answer, brands("Flor de Sol"));
      yield* all.importFrom(product({ brand: 1 }));

      expect(yield* all.log).toEqual(["Product 1 Supplier Brand Florsol → Flor de Sol"]);
      expect((yield* Ref.get(all.followed))!.supplierBrands.map(({ name }) => name)).toEqual([
        "Flor de Sol",
        "Luna",
      ]);
    }),
  );

  const pictures = ({ store }: Effect.Success<typeof world>) =>
    Effect.map(store.read, ({ Product, Variant }) => [
      ...HashMap.toValues(Product).map(({ title, images }) => [title, images]),
      ...HashMap.toValues(Variant)
        .map(({ sku, images }) => [sku, images])
        .toSorted(bySize),
    ]);
  const shades = (one: string | null, other: string | null) =>
    [
      { id: 10, image: one, values: { Color: "Red" } },
      { id: 11, image: other, values: { Color: "Blue" } },
    ] as const;

  it.effect("shows the images of Odoo, each in one place", () =>
    Effect.gen(function* () {
      const all = yield* world;
      yield* all.importFrom(product({ image: "range", variants: shades("red", null) }));
      expect(yield* pictures(all)).toEqual([
        ["Product 1", ["range"]],
        ["SKU-10", ["red"]],
        ["SKU-11", undefined],
      ]);
      expect([...(yield* Ref.get(all.pictures))].toSorted()).toEqual(["range", "red"]);

      yield* all.importFrom(product({ image: "red", variants: shades("red", "blue") }));
      expect(yield* pictures(all)).toEqual([
        ["Product 1", undefined],
        ["SKU-10", ["red"]],
        ["SKU-11", ["blue"]],
      ]);
      expect(yield* all.log).toEqual(["Product 1 images →", "Product 1 Blue images →"]);

      yield* all.decide(rolesOf(1, { Color: { role: "own" } }));
      yield* all.importFrom(product({ image: "range", variants: shades("red", null) }));
      expect(yield* pictures(all)).toEqual(
        expect.arrayContaining([
          ["Product 1 Red", undefined],
          ["Product 1 Blue", ["range"]],
        ]),
      );
    }),
  );

  it.effect("leaves the images of an Operator alone, and a new Variant still brings its own", () =>
    Effect.gen(function* () {
      const all = yield* world;
      yield* all.importFrom(product({ image: "range", variants: shades("red", null) }));
      yield* all.write({ images: [Information.ImageId.make("mine")] });
      yield* all.importFrom(product({ image: "range 2", variants: shades("red", "blue") }));

      expect(yield* pictures(all)).toEqual([
        ["Product 1", ["mine"]],
        ["SKU-10", ["red"]],
        ["SKU-11", ["blue"]],
      ]);
    }),
  );

  it.effect("keeps a Product as it was when nobody can use its new image", () =>
    Effect.gen(function* () {
      const all = yield* world;
      const both = (image: string, price: string) =>
        [
          product({ image, variants: [{ id: 10, price }] }),
          { id: 2, variants: [{ id: 20, price }] },
        ] as const;
      yield* all.importFrom(...both("old", "5.00"));

      for (const [answer, reason] of [
        [{ mimeType: "image/svg+xml" }, "Its image is “image/svg+xml”."],
        [{ checksum: "another" }, "Its image changed during the import."],
      ] as const) {
        yield* Ref.set(all.gives, (checksum) => ({ checksum, ...answer }));
        const { problems } = yield* all.importFrom(...both("new", "6.00"));
        expect(problems).toEqual([
          { odooId: 1, name: "Product 1", reason: expect.stringContaining(reason) },
        ]);
      }
      expect(yield* all.shelf).toEqual({
        "Product 1": { "SKU-10": 5 },
        "Product 2": { "SKU-20": 6 },
      });
      expect(yield* pictures(all)).toContainEqual(["Product 1", ["old"]]);
    }),
  );

  const Word = Schema.Literals(["", "a", "b", "c"]);
  const Event = Schema.Struct({ by: Schema.Literals(["Odoo", "Operator"]), says: Word });
  it.prop("is two layers, of which the Operator's wins", [Schema.Array(Event)], ([events]) => {
    const textOf = (says: string) => (says === "" ? null : { text: says });
    let now: Information.Information = { title: "Aloe", odoo: {} };
    const layers = { odoo: "", own: undefined as string | undefined };
    for (const { by, says } of events) {
      if (by === "Odoo") {
        now = Information.follow(now, textOf(says) ?? {});
        layers.odoo = says;
      } else {
        now = { title: now.title, odoo: now.odoo, ...textOf(says) };
        layers.own = says;
      }
      if (layers.own === layers.odoo) {
        layers.own = undefined;
      }
      expect(now.text ?? "").toBe(layers.own ?? layers.odoo);
      expect(Information.isOwn(now, "text")).toBe(layers.own !== undefined);
    }
  });
});

describe("Taxes", () => {
  const withBoth = { fiscal_positions: [CANARY, PENINSULA] };
  const delivered = (...taxes: ReturnType<typeof taxed>) => ({ delivery_taxes: taxes });
  const product = (igic: number, iva: number) => ({
    id: 1,
    positionTaxes: taxed(igic, iva),
    variants: [{ id: 10 }] as const,
  });
  const classes = Effect.fnUntraced(function* ({
    store,
  }: {
    store: Effect.Success<typeof world>["store"];
  }) {
    const { Product } = yield* store.read;
    return HashMap.toValues(Product).map(({ taxes }) => taxes);
  });

  it.effect("gives a Product the tax of each place, and moves it when Odoo does", () =>
    Effect.gen(function* () {
      const all = yield* world;
      yield* Ref.set(all.answer, { ...withBoth, ...delivered(...taxed(7, 21)) });
      yield* all.importFrom(product(7, 21));
      yield* all.importFrom(product(3, 10));

      expect(yield* classes(all)).toEqual([
        {
          es: { name: "IVA", percent: 10 },
          "es-gc": { name: "IGIC", percent: 3 },
          "es-tf": { name: "IGIC", percent: 3 },
        },
      ]);
      expect(yield* all.log).toEqual(["Product 1 tax IGIC 7 % · IVA 21 % → IGIC 3 % · IVA 10 %"]);
      expect(yield* all.importFrom(product(3, 10))).toMatchObject({ updated: 0, unchanged: 1 });

      yield* all.undo;
      expect(yield* classes(all)).toMatchObject([{ es: { percent: 21 }, "es-tf": { percent: 7 } }]);
    }),
  );

  it.effect("names every Province that Odoo has no tax for", () =>
    Effect.gen(function* () {
      const all = yield* world;
      const untaxed = Effect.map(Ref.get(all.followed), (rules) =>
        Object.fromEntries(rules!.untaxed.map(({ province, reason }) => [province, reason])),
      );
      yield* Ref.set(all.answer, {
        fiscal_positions: [CANARY],
        ...delivered(taxed(7, 21)[0]!),
      });
      yield* all.importFrom({
        id: 1,
        positionTaxes: taxed(3, 10).slice(0, 1),
        variants: [{ id: 10 }],
      });
      expect(yield* untaxed).toEqual({ "es-m": "no rule", "es-pm": "no rule", "es-ce": "no rule" });
      expect(yield* classes(all)).toEqual([
        { "es-gc": { name: "IGIC", percent: 3 }, "es-tf": { name: "IGIC", percent: 3 } },
      ]);

      const ceuta = { id: 3, name: "Ceuta", provinces: ["es-ce"] };
      yield* Ref.set(all.answer, {
        fiscal_positions: [ceuta, CANARY, PENINSULA],
        delivery_taxes: [{ position_id: 1, tax: null }, taxed(7, 21)[1]!],
      });
      yield* all.importFrom(product(3, 10));
      expect(yield* untaxed).toEqual({
        "es-ce": "another rule",
        "es-gc": "no delivery tax",
        "es-tf": "no delivery tax",
      });
      expect((yield* Ref.get(all.followed))!.delivery).toEqual({
        es: { name: "IVA", percent: 21 },
      });
    }),
  );

  it.effect("keeps a Product as it is when Odoo has no single tax for it", () =>
    Effect.gen(function* () {
      const all = yield* world;
      yield* Ref.set(all.answer, { ...withBoth, ...delivered(...taxed(7, 21)) });
      yield* all.importFrom(product(3, 10));
      const { problems } = yield* all.importFrom({
        ...product(3, 10),
        positionTaxes: [{ position_id: 1, tax: null }, taxed(3, 10)[1]!],
      });

      expect(problems).toMatchObject([
        {
          reason:
            "It needs exactly one percent tax for “Canary Islands”. Correct its taxes in Odoo.",
        },
      ]);
      expect(yield* classes(all)).toMatchObject([{ "es-tf": { percent: 3 } }]);
    }),
  );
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

  describe("when many Products would leave at once", () => {
    const catalog = Array.from({ length: 12 }, (_, index) => ({
      id: index + 1,
      variants: [{ id: (index + 1) * 10 }] as const,
    }));
    const [kept, ...others] = catalog;
    const publishAll = Effect.fnUntraced(function* (
      { importFrom, publish }: Effect.Success<typeof world>,
      products: typeof catalog,
    ) {
      yield* importFrom(...catalog);
      yield* Effect.forEach(products, ({ id }) => publish(`Product ${id}`));
    });
    const count = (titles: ReadonlyArray<string>, form: RegExp) =>
      titles.filter((title) => form.test(title)).length;
    const WAITS = /\?$/;
    const OUT = /^\(/;

    it.effect("holds them, and still does everything else", () =>
      Effect.gen(function* () {
        const all = yield* world;
        const { importFrom, shelf, log } = all;
        yield* publishAll(all, catalog);

        const cheaper = { id: 1, variants: [{ id: 10, price: "9.00" }] } as const;
        yield* importFrom(cheaper);
        expect(count(Object.keys(yield* shelf), WAITS)).toBe(11);
        expect(yield* shelf).toMatchObject({
          "Product 1!": { "SKU-10": 9 },
          "Product 2!?": { "SKU-20": 10 },
        });
        expect((yield* log).toSorted().slice(0, 2)).toEqual([
          "Product 1! price 10 → 9",
          "Product 10! left the shop → waits",
        ]);
        expect(yield* importFrom(cheaper)).toMatchObject({ updated: 0 });
      }),
    );

    it.effect("takes out those that an Operator chose, and keeps those that Odoo sells again", () =>
      Effect.gen(function* () {
        const all = yield* world;
        const { importFrom, shelf, store, takeOut, log } = all;
        yield* publishAll(all, catalog);
        yield* importFrom(kept!);

        const second = HashMap.toValues((yield* store.read).Product).find(
          ({ title }) => title === "Product 2!",
        )!;
        yield* takeOut(second.id);
        expect(count(Object.keys(yield* shelf), OUT)).toBe(1);
        expect(count(Object.keys(yield* shelf), WAITS)).toBe(10);
        expect(yield* log).toEqual(["Product 2! left the shop →"]);

        yield* importFrom(kept!, catalog[2]!);
        expect(count(Object.keys(yield* shelf), WAITS)).toBe(9);
        expect(yield* log).toEqual(["Product 3! proposal withdrawn →"]);
        yield* importFrom(...catalog);
        expect(count(Object.keys(yield* shelf), WAITS)).toBe(0);
        expect(count(Object.keys(yield* shelf), OUT)).toBe(0);
      }),
    );

    it.effect("holds nothing for ten Products, or for drafts", () =>
      Effect.gen(function* () {
        const all = yield* world;
        yield* publishAll(all, others.slice(1));

        yield* all.importFrom(kept!);
        expect(count(Object.keys(yield* all.shelf), WAITS)).toBe(0);
        expect(count(Object.keys(yield* all.shelf), OUT)).toBe(11);
      }),
    );
  });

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
      const { importFrom, approve, proposals, shelf, publish } = yield* world;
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
      expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": 12, "SKU-11": "10?" } });
      expect(yield* importFrom(both)).toMatchObject({ unchanged: 1 });

      expect(yield* approve(...(yield* proposals))).toMatchObject({ updated: 1 });
      expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": 12, "SKU-11": 10 } });
      expect(yield* importFrom(both)).toMatchObject({ unchanged: 1 });
    }),
  );

  it.effect("holds a price that changes a lot, and uses the price that the Operator approved", () =>
    Effect.gen(function* () {
      const { importFrom, approve, proposals, shelf, publish } = yield* world;
      const costs = (price: string) => importFrom({ id: 1, variants: [{ id: 10, price }] });
      yield* costs("10.00");
      yield* publish("Product 1");

      for (const [price, shown] of [
        ["12.99", 12.99],
        ["10.00", 10],
        ["13.00", "10, 13?"],
        ["7.00", "10, 7?"],
        ["0.00", "10, none?"],
        ["7.01", 7.01],
        ["10.00", "7.01, 10?"],
      ] as const) {
        yield* costs(price);
        expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": shown } });
      }

      const seen = yield* proposals;
      yield* costs("100.00");
      yield* approve(...seen);
      expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": "7.01, 100?" } });
      yield* approve(...(yield* proposals));
      expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": 100 } });

      yield* costs("0.00");
      yield* approve(...(yield* proposals));
      expect(yield* shelf).toEqual({ "Product 1!": { "SKU-10": null } });
    }),
  );

  it.effect.each([
    { name: "without tax", taxes: [] },
    { name: "with tax", taxes: [IGIC] },
  ])("holds a change of exactly 30 percent, in prices $name", ({ taxes }) =>
    Effect.gen(function* () {
      const { importFrom, proposals, publish } = yield* world;
      const costs = (price: string) => importFrom({ id: 1, taxes, variants: [{ id: 10, price }] });
      yield* costs("19.90");
      yield* publish("Product 1");

      yield* costs("13.93");
      expect(yield* proposals).toHaveLength(1);
      yield* costs("13.94");
      expect(yield* proposals).toHaveLength(0);
    }),
  );

  it.effect("tells an Operator what changed, line by line", () =>
    Effect.gen(function* () {
      const { importFrom, approve, proposals, publish, log } = yield* world;
      const small = { id: 10, values: { Size: "250 ml" } };
      const large = { id: 11, values: { Size: "500 ml" }, price: "20.00" };
      yield* importFrom({ id: 1, variants: [small] }, { id: 2, variants: [{ id: 20 }] });
      expect((yield* log).toSorted()).toEqual(["Product 1 draft → 1", "Product 2 draft → 1"]);
      yield* publish("Product 1");

      yield* importFrom({ id: 1, variants: [{ ...small, sku: "NEW", price: "1.00" }, large] });
      expect((yield* log).toSorted()).toEqual([
        "Product 1! 250 ml SKU SKU-10 → NEW",
        "Product 1! 250 ml price 10 → 1 waits",
        "Product 1! 500 ml new Variant → 20 waits",
        "Product 2 left the shop →",
      ]);

      yield* approve(...(yield* proposals).filter(([, price]) => price === 20));
      expect(yield* log).toEqual(["Product 1! 500 ml price → 20"]);

      yield* importFrom(
        { id: 1, variants: [{ ...small, sku: "NEW" }] },
        { id: 2, variants: [{ id: 20 }] },
      );
      expect((yield* log).toSorted()).toEqual([
        "Product 1! 250 ml proposal withdrawn 1 → 10",
        "Product 1! 500 ml removed Variant 20 →",
        "Product 2 came back →",
      ]);
    }),
  );

  it.effect("takes an import back, with the names that moved and the Variants that went away", () =>
    Effect.gen(function* () {
      const { importFrom, publish, shelf, undo } = yield* world;
      const small = { id: 10, sku: "A", values: { Size: "250 ml" } };
      const large = { id: 11, sku: "B", values: { Size: "500 ml" } };
      const first = [
        { id: 1, variants: [small, large] },
        { id: 2, variants: [{ id: 20, sku: "C" }] },
      ] as const;
      yield* importFrom(...first);
      yield* publish("Product 1");
      const before = yield* shelf;

      const second = [
        { id: 1, variants: [{ ...small, sku: "C", price: "11.00" }] },
        { id: 3, variants: [{ id: 30, sku: "A" }] },
      ] as const;
      yield* importFrom(...second);
      const after = yield* shelf;

      expect(yield* undo).toMatchObject({ problems: [] });
      expect(yield* shelf).toEqual({ ...before, "(Product 3)": { "-": 10 } });

      yield* importFrom(...second);
      expect(yield* shelf).toEqual(after);
    }),
  );

  it.effect("does not take a Variant away that is in an open Order", () =>
    Effect.gen(function* () {
      const { importFrom, ordered, shelf, store, undo } = yield* world;
      const small = { id: 10, values: { Size: "250 ml" } };
      yield* importFrom({ id: 1, variants: [small] });
      yield* importFrom({ id: 1, variants: [small, { id: 11, values: { Size: "500 ml" } }] });
      const before = yield* shelf;
      yield* Ref.set(ordered, HashSet.fromIterable(HashMap.keys((yield* store.read).Variant)));

      expect(yield* undo).toMatchObject({
        problems: [{ odooId: 1, reason: expect.stringContaining("“500 ml” is in an open Order") }],
      });
      expect(yield* shelf).toEqual(before);
    }),
  );

  describe("when an Operator divides a Product", () => {
    const oil = {
      id: 1,
      name: "Oil",
      variants: [
        { id: 10, values: { Scent: "Lemon", Form: "Drops" } },
        { id: 11, values: { Scent: "Lemon", Form: "Spray" } },
        { id: 12, values: { Scent: "Rose", Form: "Drops" } },
      ],
    } as const;
    const WHOLE = { Oil: { "SKU-10": 10, "SKU-11": 10, "SKU-12": 10 } };
    const byScent = rolesOf(1, { Scent: { role: "own" } });

    it.effect("gives each value a Product, and the old one leaves with its records", () =>
      Effect.gen(function* () {
        const { importFrom, decide, shelf, seen, store } = yield* world;
        yield* importFrom(oil);
        yield* decide(byScent);

        expect(yield* importFrom(oil)).toMatchObject({ created: 2, updated: 1, problems: [] });
        expect(yield* shelf).toEqual({
          "(Oil)": { "-": 10 },
          "Oil Lemon": { "SKU-10": 10, "SKU-11": 10 },
          "Oil Rose": { "SKU-12": 10 },
        });
        expect(HashMap.size((yield* store.read).Variant)).toBe(6);
        expect(yield* importFrom(oil)).toMatchObject({ created: 0, updated: 0, unchanged: 3 });
        expect(yield* Ref.get(seen)).toMatchObject([{ odooId: 1, facts: { name: "Oil" } }]);
      }),
    );

    it.effect("brings the first Product back with its old records", () =>
      Effect.gen(function* () {
        const { importFrom, decide, shelf, store } = yield* world;
        yield* importFrom(oil);
        const before = yield* store.read;
        yield* decide(byScent);
        yield* importFrom(oil);
        yield* decide();
        yield* importFrom(oil);

        expect(yield* shelf).toMatchObject(WHOLE);
        const after = yield* store.read;
        for (const id of HashMap.keys(before.Variant)) {
          expect(HashMap.get(after.Variant, id)).toEqual(HashMap.get(before.Variant, id));
        }
      }),
    );

    it.effect("takes the division back with Undo", () =>
      Effect.gen(function* () {
        const { importFrom, decide, shelf, undo } = yield* world;
        yield* importFrom(oil);
        yield* decide(byScent);
        yield* importFrom(oil);

        expect(yield* undo).toMatchObject({ problems: [] });
        expect(yield* shelf).toMatchObject({ ...WHOLE, "(Oil Rose)": {} });
      }),
    );

    it.effect("does not wait for an Operator, however many Products it replaces", () =>
      Effect.gen(function* () {
        const { importFrom, decide, publish, shelf } = yield* world;
        const oils = Array.from({ length: 11 }, (_, index) => ({
          id: index + 1,
          name: `Oil ${index}`,
          variants: [
            { id: index * 10 + 100, values: { Scent: "Lemon" } },
            { id: index * 10 + 101, values: { Scent: "Rose" } },
          ] as const,
        }));
        yield* importFrom(...oils);
        for (const { name } of oils) {
          yield* publish(name);
        }
        yield* decide(...oils.map(({ id }) => rolesOf(id, { Scent: { role: "own" } })));

        expect(yield* importFrom(...oils)).toMatchObject({ created: 22, problems: [] });
        expect(Object.keys(yield* shelf).filter((title) => title.endsWith("?"))).toEqual([]);
      }),
    );

    it.effect("keeps everything as it is when a role is not possible any more", () =>
      Effect.gen(function* () {
        const { importFrom, decide, shelf } = yield* world;
        yield* decide(byScent);
        yield* importFrom(oil);
        const before = yield* shelf;
        yield* decide(rolesOf(1, { Scent: { role: "own" }, Form: { role: "heading" } }));

        expect(yield* importFrom(oil)).toMatchObject({
          updated: 0,
          problems: [{ odooId: 1, name: "Oil", reason: expect.stringContaining("heading") }],
        });
        expect(yield* shelf).toEqual(before);
      }),
    );
  });

  it.effect("leaves a Product alone that an Operator made by hand", () =>
    Effect.gen(function* () {
      const { importFrom, shelf, store } = yield* world;
      const product = Product.make({
        id: ProductId.make("by-hand"),
        title: "By hand",
        status: "published",
        channel: SalesChannelId.make("web"),
        options: { Form: ["Default"] },
        odoo: {},
      });
      const variant = Variant.make({
        id: VariantId.make("by-hand"),
        product: product.id,
        choice: { Form: "Default" },
        sku: Sku.make("MINE"),
        odoo: {},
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
  description: Schema.Literals(["", "One.", "Two."]),
  brand: Schema.NullOr(Schema.Literals([1, 2])),
  image: Schema.NullOr(Schema.Literals(["range", "red"])),
  isDivided: Schema.Boolean,
  variants: Schema.Array(
    Schema.Struct({
      slot: Schema.Literals([0, 1, 2]),
      image: Schema.NullOr(Schema.Literals(["range", "red", "blue"])),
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
  publish: Schema.Boolean,
});
const History = Schema.Array(Catalog).check(Schema.isMinLength(1), Schema.isMaxLength(5));

const productsOf = (catalog: typeof Catalog.Type): ReadonlyArray<ProductSketch> =>
  ([1, 2, 3] as const).map((id) => {
    const { sold, description, brand, image, variants } = catalog[id];
    const slots = [...new Map(variants.map((variant) => [variant.slot, variant])).values()];
    return {
      id,
      sold,
      description,
      image,
      ...(brand === null ? null : { brand }),
      variants: slots.map(({ slot, ...variant }) => ({
        ...variant,
        id: id * 10 + slot,
        values: { Size: `size ${slot}` },
      })) as never,
    };
  });

const rolesIn = (catalog: typeof Catalog.Type) =>
  ([1, 2, 3] as const).flatMap((id) =>
    catalog[id].isDivided ? [rolesOf(id, { Size: { role: "own" } })] : [],
  );

const bySize = (one: ReadonlyArray<unknown>, other: ReadonlyArray<unknown>) =>
  String(one[0]).localeCompare(String(other[0]));

/** Every record by Product title, without the IDs that Medusa gives. */
const contentOf = ({ Product, Variant }: Listings<"Live">) =>
  Object.fromEntries(
    HashMap.toValues(Product).map(({ id, title, ...product }) => [
      title,
      {
        ...product,
        variants: HashMap.toValues(Variant)
          .filter((variant) => variant.product === id)
          .map(({ id: _id, product: _product, ...variant }) => variant)
          .sort((one, other) => bySize([one.choice["Size"]], [other.choice["Size"]])),
      },
    ]),
  );

it.effect.prop(
  "whatever an import did, and wherever it stopped, Undo shows the shop from before it",
  [History, Catalog],
  ([history, last]) =>
    Effect.gen(function* () {
      const { importFrom, decide, undo, store, changes, writesLeft } = yield* world;
      for (const catalog of history) {
        yield* decide(...rolesIn(catalog));
        yield* importFrom(...productsOf(catalog));
      }
      const before = contentOf(yield* store.read);
      const count = (yield* Ref.get(changes)).length;

      yield* Ref.set(writesLeft, last.stopAfter);
      yield* decide(...rolesIn(last));
      yield* Effect.exit(importFrom(...productsOf(last)));
      yield* Ref.set(writesLeft, Number.POSITIVE_INFINITY);
      if ((yield* Ref.get(changes)).length === count) {
        return;
      }

      expect(yield* undo).toMatchObject({ problems: [] });
      const shown = contentOf(yield* store.read);
      expect(Object.fromEntries(Object.keys(before).map((title) => [title, shown[title]]))).toEqual(
        before,
      );
    }),
  { arbitrary: { runs: 1000 }, timeout: 30_000 },
);

let checked = 0;
it.effect.prop(
  "whatever happened before, one complete import and an approval make the shop agree with Odoo",
  [History],
  ([history]) =>
    Effect.gen(function* () {
      const { importFrom, approve, decide, proposals, store, writesLeft } = yield* world;
      for (const catalog of history) {
        yield* Ref.set(writesLeft, catalog.stopAfter);
        yield* decide(...rolesIn(catalog));
        yield* Effect.exit(importFrom(...productsOf(catalog)));
        if (catalog.publish) {
          const live = yield* store.read;
          const published = Result.getOrThrow(
            Listing.state("Wanted", {
              Product: HashMap.toValues(live.Product).map((product) => ({
                ...product,
                status: "published" as const,
                images: [Information.ImageId.make("mine")] as const,
              })),
              Variant: HashMap.toValues(live.Variant),
            }),
          );
          yield* Listing.converge(live, published, store.write);
        }
      }
      yield* Ref.set(writesLeft, Number.POSITIVE_INFINITY);
      const last = productsOf(history.at(-1)!);
      yield* importFrom(...last);
      const { problems } = yield* approve(...(yield* proposals));

      const refused = new Set(problems.map(({ odooId }) => odooId));
      const live = yield* store.read;
      for (const { product, images = [] } of HashMap.values(live.Variant)) {
        const shared = new Set(Option.getOrThrow(HashMap.get(live.Product, product)).images);
        expect(images.filter((image) => shared.has(image))).toEqual([]);
      }
      const rowsOf = (id: number) => {
        const products = new Map(
          HashMap.toValues(live.Product).flatMap((product) =>
            product.channel && product.title.startsWith(`Product ${id}`)
              ? [[product.id, product.title.replace(`Product ${id}`, "").trim()] as const]
              : [],
          ),
        );
        return HashMap.toValues(live.Variant)
          .filter(({ product }) => products.has(product))
          .map(({ product, choice, sku, stock, barcode, price }) => [
            choice["Size"] ?? products.get(product),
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

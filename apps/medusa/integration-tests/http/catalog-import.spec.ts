import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { setTimeout as sleep } from "node:timers/promises";
import type { LogEntry, LogResponse } from "~/api/admin/catalog/types";
import type { CatalogModuleService } from "~/modules/catalog";
import { CATALOG_MODULE } from "~/modules/catalog";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import type { SeededTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { IGIC_INCLUDED, odooAttribute, odooItem, odooVariant, startOdoo } from "../utils/odoo";
import { giveFacts } from "../utils/facts";
import { signInAsOperator } from "../utils/operator";

jest.setTimeout(120 * 1000);

const StartedSchema = z.object({ catalog_import: z.object({ id: z.string() }) });
const ImportSchema = z.object({
  id: z.string(),
  state: z.enum(["running", "done", "failed"]),
  created: z.number(),
  updated: z.number(),
  unchanged: z.number(),
  skipped: z.number(),
  problems: z.array(z.object({ odooId: z.number(), name: z.string(), reason: z.string() })),
  error: z.string().nullable(),
});
const ImportResponseSchema = z.object({ catalog_import: ImportSchema });

/** As a Shopper sees them. Medusa's own types leave the rank out. */
const inOrder = (values: ReadonlyArray<{ value: string; rank?: number | null }>) =>
  [...values].sort((one, other) => (one.rank ?? 0) - (other.rank ?? 0)).map(({ value }) => value);

/** The Operator's part of a Product. */
const WRITTEN = {
  description: "A gel for dry skin.",
  images: [{ url: "https://images.example/gel.jpg" }],
};

const TOMORROW = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

const SIZE = odooAttribute(1, "Size", { 11: "250 ml", 12: "500 ml" });

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let odoo: ReturnType<typeof startOdoo>;
    let seeded: SeededTerritory;
    let publishableKey: string;
    let operator: { headers: Record<string, string> };

    beforeAll(async () => {
      seeded = await seedTerritory(getContainer(), SPAIN_DECLARATION);
      ({ publishableKey } = await seedTerritoryProbe(getContainer(), seeded));
    });

    beforeEach(async () => {
      odoo = startOdoo();
      operator = await signInAsOperator(getContainer(), api, {
        email: `operator-${Date.now()}@mze.store`,
        password: "supersecret",
      });
    });

    afterEach(() => {
      odoo.stop();
    });

    const startImport = async () => {
      const response = await api.post("/admin/catalog/imports", {}, operator);
      expect(response.status).toBe(202);

      return StartedSchema.parse(response.data).catalog_import;
    };

    const finishedImport = async () => {
      for (;;) {
        const response = await api.get("/admin/catalog/imports/latest", operator);
        const latest = ImportResponseSchema.parse(response.data).catalog_import;
        if (latest.state !== "running") {
          return latest;
        }
        await sleep(50);
      }
    };

    /** Puts these items in Odoo and imports them. */
    const importFrom = async (...items: typeof odoo.items) => {
      odoo.items = items;
      await startImport();

      return finishedImport();
    };

    const productOf = async (odooId: number) => {
      const catalog = getContainer().resolve<CatalogModuleService>(CATALOG_MODULE);
      const [mapping] = await catalog.listCatalogMappings({ kind: "product", odoo_id: odooId });
      if (!mapping) {
        throw new Error(`No Product was imported for Odoo record ${odooId}.`);
      }
      const { data } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "product",
          filters: { id: mapping.medusa_id },
          fields: [
            "id",
            "title",
            "status",
            "sales_channels.id",
            "options.title",
            "options.values.value",
            "options.values.rank",
            "variants.id",
            "variants.sku",
            "variants.title",
            "variants.metadata",
            "variants.options.value",
            "variants.price_set.prices.amount",
            "variants.inventory_items.inventory.sku",
          ],
        });
      const [product] = data;
      if (!product) {
        throw new Error(`The Product ${mapping.medusa_id} is gone.`);
      }

      return {
        ...product,
        options: Object.fromEntries(
          product.options.map(({ title, values }) => [title, inOrder(values)]),
        ),
        variants: Object.fromEntries(
          product.variants.map((variant) => [
            variant.sku,
            {
              id: variant.id,
              choice: variant.options.map(({ value }) => value).sort(),
              price: variant.price_set?.prices?.[0]?.amount ?? null,
              metadata: variant.metadata ?? {},
              stock: variant.inventory_items?.[0]?.inventory?.sku ?? null,
            },
          ]),
        ),
      };
    };

    const approve = (
      ...approved: Array<{ variant_id: string | undefined; price: number | null }>
    ) => api.post("/admin/catalog/imports", { approve: approved }, operator);

    /** Writes what Odoo does not have, and publishes. */
    const publish = async (...ids: ReadonlyArray<string>) => {
      await giveFacts(getContainer(), ...ids);
      await Promise.all(
        ids.map((id) =>
          api.post(`/admin/products/${id}`, { ...WRITTEN, status: "published" }, operator),
        ),
      );
    };

    const inStore = async (id: string, province = "es-tf") => {
      const { data } = await api.get(
        `/store/products?id=${id}&region_id=${seeded.regionId}&country_code=es` +
          `&province=${province}&fields=*variants.calculated_price`,
        { headers: { "x-publishable-api-key": publishableKey } },
      );

      return data.products[0];
    };

    it("imports a Product as a draft, and charges a Shopper the Odoo price", async () => {
      const report = await importFrom(
        odooItem(101, { name: "A-TOPIC GEL", taxes: [IGIC_INCLUDED] }, [
          odooVariant(1010, { price: "8.45" }),
        ]),
      );

      expect(report).toMatchObject({ state: "done", created: 1, problems: [] });
      const product = await productOf(101);
      expect(product).toMatchObject({ title: "A-TOPIC GEL", status: "draft" });
      expect(await inStore(product.id)).toBeUndefined();

      await publish(product.id);
      const canarias = await inStore(product.id);
      expect(canarias.variants[0].calculated_price.calculated_amount_with_tax).toBeCloseTo(8.45, 4);
      const madrid = await inStore(product.id, "es-m");
      expect(madrid.variants[0].calculated_price.calculated_amount_with_tax).toBeCloseTo(9.5556, 3);
    });

    it("changes nothing when Odoo did not change", async () => {
      const item = odooItem(102, { attributes: [SIZE] }, [
        odooVariant(1020, { values: { 1: 11 } }),
        odooVariant(1021, { values: { 1: 12 } }),
      ]);
      await importFrom(item);
      const before = await productOf(102);

      expect(await importFrom(item)).toMatchObject({ created: 0, updated: 0, unchanged: 1 });
      expect(await productOf(102)).toEqual(before);
    });

    it("keeps the Operator's title and follows Odoo's SKU and price", async () => {
      await importFrom(odooItem(103));
      const { id, variants } = await productOf(103);
      await api.post(`/admin/products/${id}`, { title: "Written by an Operator" }, operator);

      const report = await importFrom(
        odooItem(103, { name: "Renamed in Odoo" }, [
          odooVariant(1030, { default_code: "NEW-SKU", price: "12.00" }),
        ]),
      );

      expect(report).toMatchObject({ updated: 1 });
      expect(await productOf(103)).toMatchObject({
        id,
        title: "Written by an Operator",
        variants: { "NEW-SKU": { id: variants["SKU-1030"]?.id, price: 12, stock: "NEW-SKU" } },
      });
    });

    it("follows renamed attributes and values, and keeps the Variants", async () => {
      const variants = [
        odooVariant(1040, { values: { 1: 11 } }),
        odooVariant(1041, { values: { 1: 12 } }),
      ] as const;
      await importFrom(odooItem(104, { attributes: [SIZE] }, variants));
      const before = await productOf(104);

      const volume = odooAttribute(1, "Volume", { 11: "500 ml", 12: "1 l" });
      await importFrom(odooItem(104, { attributes: [volume] }, variants));

      const after = await productOf(104);
      expect(after.options).toEqual({ Volume: ["500 ml", "1 l"] });
      expect(after.variants).toMatchObject({
        "SKU-1040": { id: before.variants["SKU-1040"]?.id, choice: ["500 ml"] },
        "SKU-1041": { id: before.variants["SKU-1041"]?.id, choice: ["1 l"] },
      });
    });

    it("shows a value while a Variant has it, and removes a Variant that Odoo stops selling", async () => {
      const small = odooVariant(1050, { values: { 1: 11 } });
      const large = odooVariant(1051, { values: { 1: 12 } });
      await importFrom(odooItem(105, { attributes: [SIZE] }, [small]));
      const before = await productOf(105);
      expect(before.options).toEqual({ Size: ["250 ml"] });

      await importFrom(odooItem(105, { attributes: [SIZE] }, [small, large]));
      const both = await productOf(105);
      expect(both.options).toEqual({ Size: ["250 ml", "500 ml"] });
      expect(both.variants).toMatchObject({
        "SKU-1050": { id: before.variants["SKU-1050"]?.id, price: 10 },
        "SKU-1051": { choice: ["500 ml"], price: 10 },
      });

      await importFrom(odooItem(105, { attributes: [SIZE] }, [{ ...small, active: false }, large]));
      const one = await productOf(105);
      expect(one.options).toEqual({ Size: ["500 ml"] });
      expect(one.variants).toEqual({ "SKU-1051": both.variants["SKU-1051"] });

      await importFrom(odooItem(105, { attributes: [SIZE] }, [small, large]));
      expect((await productOf(105)).variants).toMatchObject({
        "SKU-1050": { price: 10, stock: "SKU-1050" },
        "SKU-1051": { id: both.variants["SKU-1051"]?.id },
      });
    });

    it("moves a SKU from one Product to another in one import", async () => {
      const [shampoo, soap] = [
        odooVariant(1060, { default_code: "MOVES" }),
        odooVariant(1160, { default_code: "STAYS" }),
      ];
      await importFrom(odooItem(106, {}, [shampoo]), odooItem(116, {}, [soap]));

      const report = await importFrom(
        odooItem(106, {}, [{ ...shampoo, default_code: "STAYS" }]),
        odooItem(116, {}, [{ ...soap, default_code: "MOVES" }]),
      );

      expect(report).toMatchObject({ updated: 2, problems: [] });
      expect(await productOf(106)).toMatchObject({ variants: { STAYS: { stock: "STAYS" } } });
      expect(await productOf(116)).toMatchObject({ variants: { MOVES: { stock: "MOVES" } } });
    });

    it("follows an attribute that Odoo adds, and one that Odoo removes", async () => {
      const scent = odooAttribute(2, "Scent", { 21: "Citrus", 22: "None" });
      await importFrom(odooItem(107));
      const before = await productOf(107);
      const id = before.variants["SKU-1070"]?.id;

      await importFrom(
        odooItem(107, { attributes: [SIZE, scent] }, [
          odooVariant(1070, { values: { 1: 11, 2: 21 } }),
          odooVariant(1071, { values: { 1: 11, 2: 22 } }),
        ]),
      );
      const two = await productOf(107);
      expect(Object.keys(two.options).sort()).toEqual(["Scent", "Size"]);
      expect(two.variants).toMatchObject({
        "SKU-1070": { id, choice: ["250 ml", "Citrus"] },
        "SKU-1071": { choice: ["250 ml", "None"] },
      });

      await importFrom(
        odooItem(107, { attributes: [scent] }, [
          odooVariant(1070, { values: { 2: 21 } }),
          odooVariant(1071, { values: { 2: 22 } }),
        ]),
      );
      const one = await productOf(107);
      expect(Object.keys(one.options)).toEqual(["Scent"]);
      expect(one.variants).toMatchObject({
        "SKU-1070": { id, choice: ["Citrus"] },
        "SKU-1071": { id: two.variants["SKU-1071"]?.id, choice: ["None"] },
      });
    });

    it("takes an archived Product out of the store, and brings it back as it was", async () => {
      await importFrom(odooItem(108));
      const { id } = await productOf(108);
      await publish(id);

      await importFrom(odooItem(108, { active: false }));
      expect(await inStore(id)).toBeUndefined();
      expect(await productOf(108)).toMatchObject({ status: "published", sales_channels: [] });

      await importFrom(odooItem(108));
      expect(await inStore(id)).toMatchObject({ id });
    });

    it("lets a new Variant of a Published Product wait for an Operator", async () => {
      const small = odooVariant(1090, { values: { 1: 11 } });
      const large = odooVariant(1091, { values: { 1: 12 } });
      await importFrom(odooItem(109, { attributes: [SIZE] }, [small]));
      const { id } = await productOf(109);
      await publish(id);
      const smallId = (await productOf(109)).variants["SKU-1090"]?.id;
      await api.post(
        `/admin/products/${id}/variants/${smallId}`,
        { metadata: { shelf: "A3" } },
        operator,
      );

      const both = odooItem(109, { attributes: [SIZE] }, [small, large]);
      await importFrom(both);
      expect((await productOf(109)).variants).toMatchObject({
        "SKU-1090": { price: 10, metadata: { shelf: "A3" } },
        "SKU-1091": { price: null, metadata: { price_proposal: 10 } },
      });
      expect(await importFrom(both)).toMatchObject({ unchanged: 1 });

      const waiting = (await productOf(109)).variants["SKU-1091"]?.id;
      await approve({ variant_id: waiting, price: 10 });
      expect(await finishedImport()).toMatchObject({ updated: 1, problems: [] });
      expect((await productOf(109)).variants).toMatchObject({
        "SKU-1090": { price: 10, metadata: { shelf: "A3" } },
        "SKU-1091": { price: 10, metadata: {} },
      });
    });

    it("holds a price that changes a lot, until an Operator approves it", async () => {
      const costs = (price: string) =>
        importFrom(odooItem(120, {}, [odooVariant(1200, { price })]));
      await costs("10.00");
      const { id, variants } = await productOf(120);
      await publish(id);
      const variantId = variants["SKU-1200"]?.id;

      await costs("1.00");
      expect((await productOf(120)).variants).toMatchObject({
        "SKU-1200": { price: 10, metadata: { price_proposal: 1 } },
      });

      await approve({ variant_id: variantId, price: 2 });
      await finishedImport();
      expect((await productOf(120)).variants["SKU-1200"]).toMatchObject({ price: 10 });

      await approve({ variant_id: variantId, price: 1 });
      await finishedImport();
      expect((await productOf(120)).variants["SKU-1200"]).toMatchObject({ price: 1, metadata: {} });
    });

    it("keeps many Products that would leave at once, until an Operator agrees", async () => {
      const many = Array.from({ length: 11 }, (_, index) =>
        odooItem(200 + index, { name: `Many ${index}` }),
      );
      await importFrom(...many);
      const catalog = getContainer().resolve<CatalogModuleService>(CATALOG_MODULE);
      const mappings = await catalog.listCatalogMappings({
        kind: "product",
        odoo_id: many.map(({ template }) => template.id),
      });
      await publish(...mappings.map(({ medusa_id: id }) => id));
      const { id } = await productOf(200);
      await api.post(`/admin/products/${id}`, { metadata: { shelf: "A3" } }, operator);
      const read = async (path: string) => (await api.get(`/admin/catalog${path}`, operator)).data;

      await importFrom();
      expect(await inStore(id)).toMatchObject({ id });
      expect(await read("")).toMatchObject({
        leaving_count: 11,
        leaving: expect.arrayContaining([
          { id, title: "Many 0", thumbnail: null, variant_count: 1 },
        ]),
      });
      expect(await read(`/products/${id}`)).toMatchObject({ waits_to_leave: true });

      await api.post("/admin/catalog/imports", { approve: [{ product_id: id }] }, operator);
      expect(await finishedImport()).toMatchObject({ updated: 1 });
      expect(await inStore(id)).toBeUndefined();
      expect(await read(`/imports?product_id=${id}&kind=left the shop`)).toMatchObject({
        catalog_imports: [
          { products: [{ lines: [{ kind: "left the shop" }] }] },
          { products: [{ lines: [{ kind: "left the shop", waits: true, proposal: "approved" }] }] },
        ],
      });

      await importFrom(...many);
      expect(await read("")).toMatchObject({ leaving: [], leaving_count: 0 });
      expect(await inStore(id)).toMatchObject({ id });
      const { data } = await api.get(`/admin/products/${id}?fields=metadata`, operator);
      expect(data.product.metadata).toEqual({ shelf: "A3" });
    });

    it("refuses to publish an incomplete Product, says what is missing, and changes nothing", async () => {
      await importFrom(odooItem(117, { name: "Bare" }, [odooVariant(1170, { price: "0.00" })]));
      const before = await productOf(117);

      await expect(
        api.post(
          `/admin/products/${before.id}`,
          { title: "Changed too", status: "published" },
          operator,
        ),
      ).rejects.toMatchObject({
        response: {
          status: 400,
          data: {
            message: expect.stringContaining(
              "needs a description, an image, a Variant with a price, a Supplier Brand, a kind, and a content.",
            ),
          },
        },
      });
      expect(await productOf(117)).toEqual(before);
      await expect(
        api.post(
          `/admin/products/${before.id}`,
          { status: "published", additional_data: { may_be_incomplete: true } },
          operator,
        ),
      ).rejects.toMatchObject({ response: { status: 400 } });

      await api.post(
        "/admin/products/batch",
        { update: [{ id: before.id, status: "proposed" }] },
        operator,
      );
      await expect(
        api.post(
          "/admin/products/batch",
          { update: [{ id: before.id, status: "published" }] },
          operator,
        ),
      ).rejects.toMatchObject({ response: { status: 400 } });
      expect(await productOf(117)).toMatchObject({ status: "proposed" });
    });

    it("keeps a Published Product complete, and refuses one that is not in Odoo", async () => {
      await importFrom(odooItem(118));
      const { id } = await productOf(118);
      await publish(id);
      await expect(
        api.post(`/admin/products/${id}`, { description: "" }, operator),
      ).rejects.toMatchObject({
        response: { data: { message: expect.stringContaining("needs a description.") } },
      });

      const before = await productOf(118);
      const variant = `/admin/products/${id}/variants/${before.variants["SKU-1180"]?.id}`;
      const withoutPrice = {
        response: { data: { message: expect.stringContaining("needs a Variant with a price.") } },
      };
      await expect(api.post(variant, { prices: [] }, operator)).rejects.toMatchObject(withoutPrice);
      await expect(api.delete(variant, operator)).rejects.toMatchObject(withoutPrice);
      expect(await productOf(118)).toEqual(before);

      await expect(
        api.post(
          "/admin/products",
          {
            ...WRITTEN,
            title: "By hand",
            status: "published",
            options: [{ title: "Form", values: ["One"] }],
            variants: [
              {
                title: "One",
                options: { Form: "One" },
                prices: [{ amount: 5, currency_code: "eur" }],
              },
            ],
          },
          operator,
        ),
      ).rejects.toMatchObject({
        response: {
          data: { message: expect.stringContaining("“By hand” needs a Product in Odoo") },
        },
      });
    });

    it("still imports a Published Product when Odoo replaces all its Variants", async () => {
      await importFrom(odooItem(119));
      const { id } = await productOf(119);
      await publish(id);

      expect(await importFrom(odooItem(119, {}, [odooVariant(1191)]))).toMatchObject({
        updated: 1,
        problems: [],
      });
      expect((await productOf(119)).variants).toMatchObject({ "SKU-1191": { price: null } });
    });

    it("imports the rest when one Product has a problem, and keeps its last good version", async () => {
      await importFrom(odooItem(110), odooItem(111));
      const before = await productOf(110);

      const broken = odooItem(110, {}, [
        odooVariant(1100, { price: "99.00", default_code: "BROKEN" }),
        odooVariant(1101),
      ]);
      const changed = odooItem(111, {}, [odooVariant(1110, { price: "11.00" })]);
      const report = await importFrom(broken, changed);

      expect(report).toMatchObject({
        state: "done",
        updated: 1,
        problems: [
          { odooId: 110, reason: expect.stringContaining("Archive the extra ones in Odoo") },
        ],
      });
      expect(await productOf(110)).toEqual(before);
      expect((await productOf(111)).variants).toMatchObject({ "SKU-1110": { price: 11 } });

      expect(await importFrom(odooItem(110))).toMatchObject({ problems: [] });
      expect(await productOf(110)).toEqual(before);
    });

    it("creates a Product again after an Operator deleted it", async () => {
      await importFrom(odooItem(112));
      const { id } = await productOf(112);
      await api.delete(`/admin/products/${id}`, operator);

      expect(await importFrom(odooItem(112))).toMatchObject({ created: 1, problems: [] });
      expect((await productOf(112)).id).not.toBe(id);
    });

    it("gives two Products with one name two addresses", async () => {
      const report = await importFrom(
        odooItem(113, { name: "Aloe" }),
        odooItem(114, { name: "Aloe" }),
      );

      expect(report).toMatchObject({ created: 2, problems: [] });
    });

    it("reads every page, and answers a second request with the import that runs", async () => {
      odoo.items = Array.from({ length: 120 }, (_, index) => odooItem(1000 + index));

      const [first, ...others] = await Promise.all([startImport(), startImport(), startImport()]);

      expect(others).toMatchObject([{ id: first.id }, { id: first.id }]);
      await expect(
        api.post(
          "/admin/catalog/imports",
          { approve: [{ variant_id: "variant_any", price: 1 }] },
          operator,
        ),
      ).rejects.toMatchObject({ response: { status: 409 } });
      expect(await finishedImport()).toMatchObject({ id: first.id, state: "done", created: 120 });
    });

    it("says why an import stopped", async () => {
      odoo.refusesKey = true;

      expect(await importFrom(odooItem(115))).toMatchObject({
        state: "failed",
        error: "Odoo rejected the Service User API key.",
      });
    });

    describe("the log", () => {
      const read = async <A>(path: string): Promise<A> =>
        (await api.get(`/admin/catalog${path}`, operator)).data;
      const log = (query = "") => read<LogResponse>(`/imports${query}`);

      it("tells what each import changed, and what became of a proposal", async () => {
        const costs = (price: string) => [
          odooItem(130, { name: "Aloe" }, [odooVariant(1300, { price })]),
          odooItem(131, { name: "Balm" }),
        ];
        const first = await importFrom(...costs("10.00"));
        const { id, variants } = await productOf(130);
        await publish(id);
        const variantId = variants["SKU-1300"]?.id;
        await importFrom(...costs("12.00"));
        await importFrom(...costs("12.00"));
        await importFrom(...costs("30.00"));

        const { catalog_imports: entries } = await log();
        expect(entries).toMatchObject([
          {
            can_undo: true,
            operator: expect.stringContaining("@mze.store"),
            products: [
              {
                title: "Aloe",
                lines: [{ kind: "price", before: 12, after: 30, waits: true, proposal: "waits" }],
              },
            ],
          },
          { can_undo: false, products: [{ lines: [{ kind: "price", before: 10, after: 12 }] }] },
          {
            id: first.id,
            can_undo: false,
            product_count: 2,
            products: [
              { title: "Aloe", lines: [{ kind: "draft", after: 1 }] },
              { title: "Balm", lines: [{ kind: "draft", after: 1 }] },
            ],
          },
        ]);

        await approve({ variant_id: variantId, price: 30 });
        await finishedImport();
        const { catalog_imports: later } = await log(`?product_id=${id}`);
        expect(later[1]?.products[0]?.lines).toMatchObject([{ proposal: "approved" }]);

        const { catalog_imports: found } = await log("?q=balm");
        expect(found).toMatchObject([{ id: first.id, products: [{ title: "Balm" }] }]);
        expect(await log("?q=nothing-has-this-name")).toEqual({
          catalog_imports: [],
          next_offset: null,
        });
      });

      it("shows what waits for an Operator", async () => {
        await importFrom(
          odooItem(132, { name: "Cream" }, [odooVariant(1320, { price: "10.00" })]),
          odooItem(133, { name: "Draft" }),
          odooItem(134, { name: "Empty" }),
          odooItem(135, { name: "Wrong" }, [odooVariant(1350), odooVariant(1351)]),
        );
        const cream = await productOf(132);
        await publish(cream.id);
        const draft = await productOf(133);
        await giveFacts(getContainer(), draft.id);
        await api.post(`/admin/products/${draft.id}`, WRITTEN, operator);
        await importFrom(
          odooItem(132, { name: "Cream" }, [odooVariant(1320, { price: "0.00" })]),
          odooItem(133, { name: "Draft" }),
          odooItem(134),
          odooItem(135, {}, [odooVariant(1350), odooVariant(1351)]),
        );

        const waiting = [
          {
            variant_id: cream.variants["SKU-1320"]?.id,
            product_title: "Cream",
            sku: "SKU-1320",
            before: 10,
            after: null,
          },
        ];
        expect(await read("")).toMatchObject({
          currency_code: "eur",
          waiting,
          drafts: { complete: [{ title: "Draft", prices: [10] }], incomplete_count: 1 },
          problems: [{ odooId: 135 }],
        });
        expect(await read(`/products/${cream.id}`)).toMatchObject({
          is_in_odoo: true,
          missing: [],
          waiting,
        });
        expect(await read(`/products/${(await productOf(134)).id}`)).toMatchObject({
          missing: ["a description", "an image", "a Supplier Brand", "a kind", "a content"],
        });

        await approve({ variant_id: cream.variants["SKU-1320"]?.id, price: null });
        await finishedImport();
        await importFrom(odooItem(132, { name: "Cream" }, [odooVariant(1320, { price: "10.00" })]));
        for (const kind of ["price", "new Variant"]) {
          expect(await read(`?kind=${kind}`)).toMatchObject({
            waiting: [{ product_title: "Cream", before: null, after: 10 }],
          });
        }
      });

      it("finds changes by what they are, and work by the Product", async () => {
        const costs = (price: string) => [
          odooItem(140, { name: "Oil" }, [odooVariant(1400, { price })]),
          odooItem(141, { name: "Soap" }),
        ];
        const first = await importFrom(...costs("10.00"));
        const oil = await productOf(140);
        const soap = await productOf(141);
        await publish(oil.id);
        await giveFacts(getContainer(), soap.id);
        const { data: made } = await api.post(
          "/admin/product-categories",
          { name: "Bath" },
          operator,
        );
        const category = made.product_category.id;
        await api.post(
          `/admin/products/${soap.id}`,
          { ...WRITTEN, categories: [{ id: category }] },
          operator,
        );
        await importFrom(...costs("11.00"));
        const third = await importFrom(...costs("30.00"));

        const found = async (query: string) =>
          (await log(query)).catalog_imports.map(({ id, products }) => ({
            id,
            lines: products.flatMap(({ lines }) => lines.map(({ kind }) => kind)),
          }));
        const waits = [{ id: third.id, lines: ["price"] }];
        expect(await found("?kind=draft")).toEqual([{ id: first.id, lines: ["draft", "draft"] }]);
        expect(await found("?proposal=waits")).toEqual(waits);
        expect(await found("?kind[]=price&kind[]=draft&limit=1")).toEqual(waits);
        expect(await log("?kind=draft&limit=1")).toMatchObject({
          catalog_imports: [{ id: first.id }],
          next_offset: null,
        });
        expect(await log("?limit=2")).toMatchObject({ next_offset: 2 });
        expect((await log("?limit=2&offset=2")).catalog_imports).toHaveLength(1);
        expect(await found("?proposal=approved")).toEqual([]);
        expect(await found(`?imported_at[$gte]=${TOMORROW}`)).toEqual([]);
        expect(await found(`?imported_at[$lte]=${TOMORROW}`)).toHaveLength(3);
        expect(await found("?operator_id=user_nobody")).toEqual([]);
        expect(await found(`?sales_channel_id=${seeded.salesChannelId}&q=soap`)).toEqual([
          { id: first.id, lines: ["draft"] },
        ]);
        expect(await found(`?category_id=${category}`)).toEqual([
          { id: first.id, lines: ["draft"] },
        ]);
        expect(await found("?status=rejected")).toEqual([]);
        expect(
          (await read<{ catalog_import: LogEntry }>(`/imports/${first.id}?q=soap`)).catalog_import,
        ).toMatchObject({ product_count: 1, products: [{ title: "Soap", exists: true }] });
        for (const query of ["operator_id=user_nobody", `imported_at[$gte]=${TOMORROW}`]) {
          await expect(read(`/imports/${first.id}?${query}`)).rejects.toMatchObject({
            response: { status: 404 },
          });
        }

        expect(await read("?q=soap")).toMatchObject({
          waiting: [],
          waiting_count: 1,
          drafts: { complete: [{ title: "Soap" }], complete_count: 1 },
        });
        expect(await read("?proposal=waits")).toMatchObject({
          waiting: [{ product_title: "Oil" }],
          drafts: { complete: [] },
        });
        expect(await read(`?imported_at[$lte]=${TOMORROW}`)).toMatchObject({
          waiting: [],
          drafts: { complete: [] },
        });
        await expect(read("?status=nonsense")).rejects.toMatchObject({
          response: { status: 400 },
        });
      });

      it("previews an import, and writes nothing", async () => {
        await importFrom(odooItem(136));
        const before = await productOf(136);
        odoo.items = [
          odooItem(136, {}, [odooVariant(1360, { price: "11.00" })]),
          odooItem(137, { name: "New one" }),
        ];

        expect(await read("/preview")).toMatchObject({
          product_count: 2,
          products: expect.arrayContaining([
            expect.objectContaining({
              title: "New one",
              exists: false,
              lines: [{ kind: "draft", after: 1 }],
            }),
          ]),
        });
        expect(await productOf(136)).toEqual(before);
        expect((await log()).catalog_imports).toHaveLength(1);

        odoo.isDown = true;
        await expect(read("/preview")).rejects.toMatchObject({ response: { status: 500 } });
      });

      it("takes the latest import back, once", async () => {
        const undo = async (id: string) => {
          await api.post(`/admin/catalog/imports/${id}/undo`, {}, operator);

          return finishedImport();
        };
        const refused = { response: { status: 400 } };
        const first = await importFrom(odooItem(138));
        const before = await productOf(138);
        const second = await importFrom(odooItem(138, {}, [odooVariant(1380, { price: "12.00" })]));

        await expect(undo(first.id)).rejects.toMatchObject(refused);
        expect(await undo(second.id)).toMatchObject({ state: "done", updated: 1 });
        expect(await productOf(138)).toEqual(before);

        const { catalog_imports: entries } = await log();
        expect(entries.map(({ undoes, can_undo }) => ({ undoes, can_undo }))).toEqual([
          { undoes: second.id, can_undo: false },
          { undoes: null, can_undo: false },
          { undoes: null, can_undo: false },
        ]);
        await expect(undo(second.id)).rejects.toMatchObject(refused);

        expect(
          await importFrom(odooItem(138, {}, [odooVariant(1380, { price: "12.00" })])),
        ).toMatchObject({ updated: 1 });
      });
    });

    it("ends an import whose server stopped, and can take it back", async () => {
      const catalog = getContainer().resolve<CatalogModuleService>(CATALOG_MODULE);
      await importFrom(odooItem(142));
      const before = await productOf(142);
      const { id } = await importFrom(odooItem(142, {}, [odooVariant(1420, { price: "12.00" })]));
      const seen = new Date(Date.now() - 2 * 60 * 1000);
      await catalog.updateCatalogImports({ id, state: "running", seen_at: seen });

      expect(await finishedImport()).toMatchObject({
        id,
        state: "failed",
        error: "The server stopped during this import.",
      });
      await catalog.updateCatalogImports({ id, state: "running", seen_at: seen });
      await api.post(`/admin/catalog/imports/${id}/undo`, {}, operator);
      expect(await finishedImport()).toMatchObject({ state: "done", updated: 1 });
      expect(await productOf(142)).toEqual(before);
    });

    it("lets only an Operator import", async () => {
      await expect(api.post("/admin/catalog/imports", {})).rejects.toMatchObject({
        response: { status: 401 },
      });
    });
  },
});

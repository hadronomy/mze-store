import type { SearchTypes } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { setTimeout as sleep } from "node:timers/promises";
import type { EditInformation } from "~/api/admin/catalog/information/schema";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { odooAttribute, odooItem, odooVariant, startOdoo } from "../utils/odoo";
import { signInAsOperator } from "../utils/operator";

jest.setTimeout(120 * 1000);

const Latest = z.object({
  catalog_import: z.object({
    id: z.string(),
    state: z.enum(["running", "done", "failed"]),
    updated: z.number(),
    unchanged: z.number(),
    problems: z.array(z.object({ reason: z.string() })),
  }),
});

const Pictured = z.object({
  id: z.string(),
  thumbnail: z.string().nullable(),
  images: z.array(
    z.object({
      id: z.string(),
      url: z.string(),
      rank: z.number(),
      variants: z.array(z.object({ sku: z.string() })),
    }),
  ),
});

const Found = z.object({
  results: z.array(
    z.object({
      hits: z.array(z.object({ document: z.object({ title: z.string() }).loose() }).loose()),
      facets: z.unknown().optional(),
    }),
  ),
});

const eventually = async (check: () => Promise<void>, tries = 50): Promise<void> => {
  try {
    await check();
  } catch (error) {
    if (tries === 0) {
      throw error;
    }
    await sleep(100);
    await eventually(check, tries - 1);
  }
};

const FLORSOL = "00000000-0000-4000-a000-000000000001";
const LUNA = "00000000-0000-4000-a000-000000000002";

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let odoo: ReturnType<typeof startOdoo>;
    let seeded: Awaited<ReturnType<typeof seedTerritory>>;
    let operator: { headers: Record<string, string> };

    beforeEach(async () => {
      seeded = await seedTerritory(getContainer(), SPAIN_DECLARATION);
      odoo = startOdoo();
      odoo.supplierBrands = [
        { integration_key: FLORSOL, name: "Florsol" },
        { integration_key: LUNA, name: "Luna" },
      ];
      operator = await signInAsOperator(getContainer(), api, {
        email: "operator@mze.store",
        password: "supersecret",
      });
    });

    afterEach(async () => {
      odoo.stop();
      // The files stay on the disk, and the database does not.
      const { data } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({ entity: "odoo_image", fields: ["url"] });
      await getContainer()
        .resolve(Modules.FILE)
        .deleteFiles(data.map(({ url }) => String(url.split("/").at(-1))));
    });

    const finished = async () => {
      for (;;) {
        const { data } = await api.get("/admin/catalog/imports/latest", operator);
        const { catalog_import: latest } = Latest.parse(data);
        if (latest.state !== "running") {
          return latest;
        }
        await sleep(50);
      }
    };
    /** Imports one Product of which Odoo says this. */
    const importFrom = async (name: string, description: string | null, brand: string | null) => {
      odoo.items = [odooItem(701, { name, description, supplier_brand: brand })];
      await api.post("/admin/catalog/imports", {}, operator);

      return finished();
    };
    const product = async () => {
      const { data } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "product",
          fields: ["id", "title", "description", "product_information.supplier_brand.name"],
        });
      const [found] = z
        .array(
          z.object({
            id: z.string(),
            title: z.string(),
            description: z.string().nullable(),
            product_information: z.object({
              supplier_brand: z.object({ name: z.string() }).nullable(),
            }),
          }),
        )
        .parse(data);
      if (!found) {
        throw new Error("The shop has no Product.");
      }

      return { ...found, brand: found.product_information.supplier_brand?.name };
    };

    it("brings the title, the text and the Supplier Brand, and takes them back", async () => {
      await importFrom("Aloe", "Soft.", FLORSOL);
      expect(await product()).toMatchObject({
        title: "Aloe",
        description: "Soft.",
        brand: "Florsol",
      });

      const { id } = await importFrom("Aloe vera", null, LUNA);
      expect(await product()).toMatchObject({
        title: "Aloe vera",
        description: null,
        brand: "Luna",
      });
      const { data } = await api.get("/admin/catalog/imports", operator);
      expect(data.catalog_imports[0].products).toMatchObject([
        {
          lines: [
            { kind: "title", before: "Aloe", after: "Aloe vera" },
            { kind: "text" },
            { kind: "Supplier Brand", before: "Florsol", after: "Luna" },
          ],
        },
      ]);

      await api.post(`/admin/catalog/imports/${id}/undo`, {}, operator);
      expect(await finished()).toMatchObject({ problems: [] });
      expect(await product()).toMatchObject({
        title: "Aloe",
        description: "Soft.",
        brand: "Florsol",
      });
    });

    it("keeps what an Operator wrote in the form of Medusa", async () => {
      await importFrom("Aloe", "Soft.", FLORSOL);
      const { id } = await product();
      await api.post(`/admin/products/${id}`, { title: "My aloe", description: "" }, operator);

      // Only Odoo has other words, so nothing changed for a Shopper.
      expect(await importFrom("Aloe vera", "Softer.", FLORSOL)).toMatchObject({
        updated: 0,
        unchanged: 1,
      });
      const own = await product();
      expect(own).toMatchObject({ title: "My aloe", brand: "Florsol" });
      expect(own.description ?? "").toBe("");

      await importFrom("My aloe", "Softer.", LUNA);
      await importFrom("Aloe", "Softer.", LUNA);
      expect(await product()).toMatchObject({ title: "Aloe", brand: "Luna" });
    });

    const informationOf = async (id: string) =>
      (await api.get(`/admin/catalog/products/${id}`, operator)).data.information;
    const edit = (id: string, changes: Omit<EditInformation["products"][number], "id">) =>
      api.post("/admin/catalog/information", { products: [{ id, ...changes }] }, operator);

    it("says which values are an Operator's own, and follows Odoo again", async () => {
      await importFrom("Aloe", "Soft.", FLORSOL);
      const { id } = await product();
      expect(await informationOf(id)).toMatchObject({ own: [], news: [] });

      await api.post(`/admin/products/${id}`, { title: "My aloe", description: "Mine." }, operator);
      await edit(id, { supplier_brand_id: `sbrand_${LUNA}` });
      await importFrom("Aloe vera", "Soft.", FLORSOL);
      expect(await informationOf(id)).toMatchObject({
        supplier_brand: { name: "Luna" },
        odoo: { title: "Aloe vera", text: "Soft.", supplier_brand: { name: "Florsol" } },
        own: ["title", "text", "supplierBrand"],
        news: ["title"],
      });

      await edit(id, { keep_own: ["title"] });
      expect(await informationOf(id)).toMatchObject({
        own: ["title", "text", "supplierBrand"],
        news: [],
      });

      await edit(id, { use_odoo: ["title", "text", "supplierBrand"] });
      expect(await product()).toMatchObject({
        title: "Aloe vera",
        description: "Soft.",
        brand: "Florsol",
      });
      expect(await informationOf(id)).toMatchObject({ own: [], news: [] });
    });

    it("suggests what the name says, and fills it for many Products at once", async () => {
      const row = async () =>
        (await api.get("/admin/catalog/information", operator)).data.products[0];
      await importFrom("CREMA DE ALOE FLORSOL 100ML", "Soft.", null);
      const { id, supplier_brand, kind, content, hints } = await row();
      expect({ supplier_brand, kind, content }).toEqual({
        supplier_brand: null,
        kind: null,
        content: null,
      });
      expect(hints).toMatchObject({
        supplier_brand: { name: "Florsol" },
        kind: "cosmetic",
        content: { amount: 100, unit: "ml" },
      });

      await edit(id, {
        title: "Crema de aloe",
        supplier_brand_id: hints.supplier_brand.id,
        kind: hints.kind,
        content: hints.content,
      });
      expect(await row()).toMatchObject({
        title: "Crema de aloe",
        supplier_brand: { name: "Florsol" },
        kind: "cosmetic",
        content: { amount: 100, unit: "ml" },
        odoo: { title: "CREMA DE ALOE FLORSOL 100ML" },
        own: ["title", "supplierBrand"],
      });

      await edit(id, { use_odoo: ["title", "supplierBrand"] });
      expect(await row()).toMatchObject({
        title: "CREMA DE ALOE FLORSOL 100ML",
        supplier_brand: null,
        own: [],
      });
    });

    it("keeps the facts that only an Operator gives, through an import", async () => {
      await importFrom("Aloe", "Soft.", FLORSOL);
      const { id } = await product();
      const facts = {
        kind: "cosmetic",
        latin_name: "Aloe vera",
        content: { amount: 100, unit: "ml" },
      } as const;
      await edit(id, facts);
      await importFrom("Aloe", "Softer.", FLORSOL);
      expect(await informationOf(id)).toMatchObject(facts);

      await edit(id, { latin_name: "", content: null });
      expect(await informationOf(id)).toMatchObject({
        kind: "cosmetic",
        latin_name: null,
        content: null,
      });
      await expect(edit(id, { supplier_brand_id: "sbrand_none" })).rejects.toMatchObject({
        response: { status: 400 },
      });
    });

    const WRITTEN = { images: [{ url: "https://example.com/mine.jpg" }], status: "published" };

    it("keeps the facts of a Published Product, and lets an Operator correct them", async () => {
      await importFrom("Aloe", "Soft.", FLORSOL);
      const { id } = await product();
      await expect(api.post(`/admin/products/${id}`, WRITTEN, operator)).rejects.toMatchObject({
        response: { data: { message: expect.stringContaining("needs a kind and a content.") } },
      });
      await edit(id, { kind: "cosmetic", content: { amount: 100, unit: "ml" } });
      await api.post(`/admin/products/${id}`, WRITTEN, operator);

      await expect(edit(id, { kind: null, latin_name: "Aloe vera" })).rejects.toMatchObject({
        response: {
          data: { message: "Not saved. “Aloe” is published, so it keeps a kind." },
        },
      });
      expect(await informationOf(id)).toMatchObject({ kind: "cosmetic", latin_name: null });
      await edit(id, { kind: "supplement" });

      // Odoo takes the Supplier Brand away, so an Operator completes the Product again.
      await importFrom("Aloe", "Soft.", null);
      expect((await api.get(`/admin/catalog/products/${id}`, operator)).data.missing).toEqual([
        "a Supplier Brand",
      ]);
      await edit(id, { latin_name: "Aloe vera" });
      await edit(id, { supplier_brand_id: `sbrand_${LUNA}` });
    });

    it("shows the unit price with the price of a Shopper", async () => {
      odoo.items = [
        odooItem(701, { attributes: [odooAttribute(1, "Size", { 11: "50 ml", 12: "200 ml" })] }, [
          odooVariant(7011, { price: "10.00", values: { 1: 11 } }),
          odooVariant(7012, { price: "30.00", values: { 1: 12 } }),
        ]),
      ];
      await api.post("/admin/catalog/imports", {}, operator);
      await finished();
      const { id } = await product();
      await edit(id, { kind: "cosmetic" });

      const { data } = await api.get(`/admin/catalog/products/${id}`, operator);
      expect(data.missing).not.toContain("a content");
      const [{ price }] = data.shopper_prices;
      expect(price.unit).toEqual({
        measure: { amount: 100, unit: "ml" },
        lowest: price.highest / 2,
        highest: price.lowest * 2,
      });
    });

    it("tells the storefront what the page of a Product shows", async () => {
      odoo.items = [
        odooItem(
          701,
          {
            name: "Crema Florsol",
            description: "Soft.",
            supplier_brand: FLORSOL,
            attributes: [
              odooAttribute(1, "Scent", { 11: "Rosa", 12: "Melon" }),
              odooAttribute(2, "Size", { 21: "50 ml", 22: "200 ml" }),
            ],
          },
          [
            odooVariant(7011, { values: { 1: 11, 2: 21 } }),
            odooVariant(7012, { values: { 1: 11, 2: 22 } }),
            odooVariant(7013, { values: { 1: 12, 2: 21 } }),
          ],
        ),
      ];
      await api.post("/admin/catalog/imports", {}, operator);
      await finished();
      const [odooProduct] = (await api.get("/admin/catalog/information", operator)).data
        .odoo_products;
      await api.post(
        "/admin/catalog/roles",
        { decisions: [{ odoo_key: odooProduct.odoo_key, roles: { 1: { role: "own" } } }] },
        operator,
      );
      await finished();

      const rows = z
        .array(z.object({ id: z.string(), title: z.string() }))
        .parse((await api.get("/admin/catalog/information", operator)).data.products);
      const idOf = (title: string) => rows.find((row) => row.title === title)?.id ?? "";
      const rosa = idOf("Crema Florsol Rosa");
      const melon = idOf("Crema Florsol Melon");
      await api.post(
        `/admin/supplier-brands/sbrand_${FLORSOL}`,
        { maker: "Florsol SL", maker_address: "Calle 1", maker_contact: "hola@example.com" },
        operator,
      );
      await edit(rosa, { kind: "cosmetic", snippet_text: "Rosa for dry skin.", is_first: true });
      await edit(melon, { kind: "cosmetic" });

      const { publishableKey } = await seedTerritoryProbe(getContainer(), seeded);
      const asShopper = { headers: { "x-publishable-api-key": publishableKey } };
      const pageOf = async (id: string) =>
        (await api.get(`/store/products/${id}/information`, asShopper)).data.information;
      await expect(pageOf(rosa)).rejects.toMatchObject({ response: { status: 404 } });

      await api.post(`/admin/products/${rosa}`, WRITTEN, operator);
      expect(await pageOf(rosa)).toMatchObject({ range: [] });
      await api.post(`/admin/products/${melon}`, WRITTEN, operator);
      expect(await pageOf(rosa)).toEqual({
        supplier_brand: {
          id: `sbrand_${FLORSOL}`,
          name: "Florsol",
          maker: { name: "Florsol SL", address: "Calle 1", contact: "hola@example.com" },
          responsible_person: null,
        },
        kind: "cosmetic",
        latin_name: null,
        snippet: { title: "Crema Florsol Rosa", text: "Rosa for dry skin." },
        choices: [{ title: "Size", values: ["50 ml", "200 ml"], selector: { look: "buttons" } }],
        variants: expect.arrayContaining([
          {
            id: expect.any(String),
            content: { amount: 50, unit: "ml" },
            measure: { amount: 100, unit: "ml" },
          },
          {
            id: expect.any(String),
            content: { amount: 200, unit: "ml" },
            measure: { amount: 100, unit: "ml" },
          },
        ]),
        range: [
          {
            id: melon,
            handle: expect.any(String),
            title: "Crema Florsol Melon",
            thumbnail: expect.any(String),
            name: "Melon",
          },
        ],
      });
      expect(await informationOf(rosa)).toMatchObject({
        is_first: true,
        snippet: { title: null, text: "Rosa for dry skin." },
      });
    });

    it("lets a Shopper search what is published, by its words and by its facts", async () => {
      odoo.items = [
        odooItem(701, { name: "Jabón de almendras", supplier_brand: FLORSOL }),
        odooItem(702, { name: "Crema de aloe", supplier_brand: LUNA }),
        odooItem(703, { name: "Crema de rosa", supplier_brand: FLORSOL }),
        odooItem(704, { name: "Crema secreta", supplier_brand: LUNA }),
      ];
      await api.post("/admin/catalog/imports", {}, operator);
      await finished();
      const rows = z
        .array(z.object({ id: z.string(), title: z.string() }))
        .parse((await api.get("/admin/catalog/information", operator)).data.products);
      const { publishableKey } = await seedTerritoryProbe(getContainer(), seeded);
      const written = { ...WRITTEN, description: "Suave con la piel." };
      for (const { id, title } of rows) {
        await edit(id, {
          kind: title === "Jabón de almendras" ? "other" : "cosmetic",
          content: { amount: 100, unit: "g" },
          is_first: title === "Crema de rosa",
          ...(title === "Crema de aloe" && { latin_name: "Aloe barbadensis" }),
        });
        if (title !== "Crema secreta") {
          await api.post(`/admin/products/${id}`, written, operator);
        }
      }

      // `medusa db:migrate` and the start of a worker do this, and the test runner does not.
      const index = getContainer().resolve(Modules.SEARCH);
      await index.executeIndexMigrationPlan(await index.createIndexMigrationPlan());
      await index.reindex({ index: "product" });

      const searchFor = async (q: string, more: Partial<SearchTypes.SearchQuery> = {}) => {
        const { data } = await api.post(
          "/store/search",
          { entity: "product", filters: { q }, pagination: { order: { title: "ASC" } }, ...more },
          { headers: { "x-publishable-api-key": publishableKey } },
        );
        return Found.parse(data).results[0];
      };
      const titles = async (q: string, more?: Partial<SearchTypes.SearchQuery>) =>
        (await searchFor(q, more))?.hits.map(({ document }) => document.title);

      // The index follows the events, so it is ready a moment after the shop is.
      await eventually(async () => {
        expect(await titles("crema")).toEqual(["Crema de aloe", "Crema de rosa"]);
      });
      expect(await titles("jabones")).toEqual(["Jabón de almendras"]);
      expect(await titles("jabon")).toEqual(["Jabón de almendras"]);
      expect(await titles("almendrs")).toEqual([]);
      expect(await titles("almendrs", { search_options: { typo_tolerance: true } })).toEqual([
        "Jabón de almendras",
      ]);
      expect(await titles("crema ro", { search_options: { match_strategy: "last" } })).toEqual([
        "Crema de rosa",
      ]);
      expect(await titles("barbadensis")).toEqual(["Crema de aloe"]);
      expect(await titles("florsol")).toEqual(["Crema de rosa", "Jabón de almendras"]);
      expect(await titles("secreta")).toEqual([]);

      const all = await searchFor("suave", {
        search_options: { facets: ["supplier_brand", "kind"], disjunctive_facets: true },
        pagination: { order: { is_first: "DESC", title: "ASC" } },
      });
      expect(all?.hits.map(({ document }) => document.title)).toEqual([
        "Crema de rosa",
        "Crema de aloe",
        "Jabón de almendras",
      ]);
      expect(all?.hits[0]?.document).toMatchObject({
        supplier_brand: "Florsol",
        kind: "cosmetic",
        thumbnail: "https://example.com/mine.jpg",
      });
      expect(all?.hits[2]?.document).toMatchObject({ handle: "jabon-de-almendras" });
      expect(all?.facets).toMatchObject({
        supplier_brand: {
          values: [
            { value: "Florsol", count: 2 },
            { value: "Luna", count: 1 },
          ],
        },
        kind: {
          values: [
            { value: "cosmetic", count: 2 },
            { value: "other", count: 1 },
          ],
        },
      });

      odoo.supplierBrands = [{ integration_key: LUNA, name: "Luna Bio" }];
      await api.post("/admin/catalog/imports", {}, operator);
      await finished();
      await eventually(async () => {
        expect(await titles("bio")).toEqual(["Crema de aloe"]);
      });
    });

    it("keeps who answers for a Supplier Brand when Odoo gives it a new name", async () => {
      await importFrom("Aloe", null, FLORSOL);
      const maker = { maker: "Florsol SL", maker_address: "Calle 1\nMadrid" };
      await api.post(`/admin/supplier-brands/sbrand_${FLORSOL}`, maker, operator);
      odoo.supplierBrands = [{ integration_key: FLORSOL, name: "Florsol Bio" }];
      await importFrom("Aloe", null, FLORSOL);

      const { data } = await api.get("/admin/supplier-brands", operator);
      expect(data.supplier_brands).toMatchObject([
        { name: "Florsol Bio", ...maker, product_count: 1 },
        { name: "Luna", maker: null, product_count: 0 },
      ]);
    });

    describe("images", () => {
      const MINE = "https://example.com/mine.jpg";

      /** One lipstick in two colours. Each image is the one that Odoo has under that checksum. */
      const importPictures = async (
        image: string | null,
        [red, pink]: readonly [red: string | null, pink: string | null],
      ) => {
        odoo.items = [
          odooItem(
            801,
            {
              name: "Lipstick",
              image,
              attributes: [odooAttribute(1, "Tone", { 11: "Red", 12: "Pink" })],
            },
            [
              odooVariant(8011, { values: { 1: 11 }, image: red }),
              odooVariant(8012, { values: { 1: 12 }, image: pink }),
            ],
          ),
        ];
        await api.post("/admin/catalog/imports", {}, operator);

        return finished();
      };
      const pictured = async () => {
        const { data } = await getContainer()
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({
            entity: "product",
            fields: [
              "id",
              "thumbnail",
              "images.id",
              "images.url",
              "images.rank",
              "images.variants.sku",
            ],
          });

        return Pictured.parse(data[0]);
      };
      /** “red: SKU-8011” for each image, in the order of a Shopper. */
      const gallery = async () =>
        (await pictured()).images
          .toSorted((one, other) => one.rank - other.rank)
          .map(({ url, variants }) =>
            [
              /(?:\d+-)?(\w+)\.\w+$/u.exec(url)?.[1],
              ...variants.map(({ sku }) => sku).toSorted(),
            ].join(" "),
          );

      it("brings the images of a Product and of each Variant, and takes them back", async () => {
        expect(await importPictures("box", ["red", "pink"])).toMatchObject({ problems: [] });
        expect(await gallery()).toEqual(["box", "red SKU-8011", "pink SKU-8012"]);
        expect((await pictured()).thumbnail).toMatch(/box\.png$/u);
        expect(await importPictures("box", ["red", "pink"])).toMatchObject({ updated: 0 });

        const { id } = await importPictures("bag", ["red", null]);
        expect(await gallery()).toEqual(["bag", "red SKU-8011"]);
        expect((await pictured()).thumbnail).toMatch(/bag\.png$/u);

        await api.post(`/admin/catalog/imports/${id}/undo`, {}, operator);
        expect(await finished()).toMatchObject({ problems: [] });
        expect(await gallery()).toEqual(["box", "red SKU-8011", "pink SKU-8012"]);
      });

      it("keeps the images that an Operator chose", async () => {
        await importPictures("box", ["red", null]);
        const { id, images } = await pictured();
        const red = images.find(({ variants }) => variants.length > 0);
        await api.post(
          `/admin/products/${id}`,
          { images: [{ url: MINE }, { id: red?.id, url: red?.url }], thumbnail: MINE },
          operator,
        );

        await importPictures("bag", ["red", "pink"]);
        expect((await gallery()).toSorted()).toEqual(["mine", "pink SKU-8012", "red SKU-8011"]);
        expect((await pictured()).thumbnail).toBe(MINE);
        expect(await informationOf(id)).toMatchObject({ own: ["images"], news: ["images"] });

        await edit(id, { use_odoo: ["images"] });
        expect((await gallery()).toSorted()).toEqual(["bag", "pink SKU-8012", "red SKU-8011"]);
        expect((await pictured()).thumbnail).toMatch(/bag\.png$/u);
        expect(await informationOf(id)).toMatchObject({ own: [], news: [] });
      });

      it("refuses a Product with an image that a browser cannot be trusted with", async () => {
        odoo.imageType = "image/svg+xml";

        expect(await importPictures("box", [null, null])).toMatchObject({
          problems: [
            { reason: "Its image is “image/svg+xml”. Use a JPEG, a PNG, a WebP or a GIF." },
          ],
        });
      });
    });
  },
});

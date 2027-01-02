import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { setTimeout as sleep } from "node:timers/promises";
import type { EditInformation } from "~/api/admin/catalog/information/schema";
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

const FLORSOL = "00000000-0000-4000-a000-000000000001";
const LUNA = "00000000-0000-4000-a000-000000000002";

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let odoo: ReturnType<typeof startOdoo>;
    let operator: { headers: Record<string, string> };

    beforeEach(async () => {
      await seedTerritory(getContainer(), SPAIN_DECLARATION);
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

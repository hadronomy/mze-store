import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { setTimeout as sleep } from "node:timers/promises";
import type { CatalogProductResponse } from "~/api/admin/catalog/types";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { odooAttribute, odooItem, odooVariant, startOdoo } from "../utils/odoo";
import { signInAsOperator } from "../utils/operator";

jest.setTimeout(120 * 1000);

const ImportResponseSchema = z.object({
  catalog_import: z.object({
    state: z.enum(["running", "done", "failed"]),
    created: z.number(),
    updated: z.number(),
    problems: z.array(z.object({ reason: z.string() })),
  }),
});

const SCENT = odooAttribute(1, "Flor/Olor", { 11: "Limón", 12: "Lavanda" });
const FORM = odooAttribute(2, "Flor/Formato", { 21: "Gotas", 22: "Spray" });
const OIL = odooItem(701, { name: "Aceite esencial", attributes: [SCENT, FORM] }, [
  odooVariant(7010, { values: { 1: 11, 2: 21 } }),
  odooVariant(7011, { values: { 1: 11, 2: 22 } }),
  odooVariant(7012, { values: { 1: 12, 2: 21 } }),
]);
const MIST = odooItem(702, { name: "Bruma", attributes: [SCENT] }, [
  odooVariant(7020, { values: { 1: 11 } }),
  odooVariant(7021, { values: { 1: 12 } }),
]);
const OWN_SCENT = { 1: { role: "own" } } as const;

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let odoo: ReturnType<typeof startOdoo>;
    let operator: { headers: Record<string, string> };

    beforeEach(async () => {
      await seedTerritory(getContainer(), SPAIN_DECLARATION);
      odoo = startOdoo();
      odoo.items = [OIL, MIST];
      operator = await signInAsOperator(getContainer(), api, {
        email: "operator@mze.store",
        password: "supersecret",
      });
      await api.post("/admin/catalog/imports", {}, operator);
      await finishedImport();
    });

    afterEach(() => {
      odoo.stop();
    });

    const finishedImport = async () => {
      for (;;) {
        const { data } = await api.get("/admin/catalog/imports/latest", operator);
        const { catalog_import: latest } = ImportResponseSchema.parse(data);
        if (latest.state !== "running") {
          return latest;
        }
        await sleep(50);
      }
    };

    /** The first Product that stood for the Odoo Product. */
    const firstProductOf = async (odooId: number) => {
      const [mapping] = await getContainer()
        .resolve<CatalogModuleService>(CATALOG_MODULE)
        .listCatalogMappings({ kind: "product", odoo_id: odooId, part: "" });

      return String(mapping?.medusa_id);
    };

    const divisionOf = async (id: string) => {
      const response = await api.get(`/admin/catalog/products/${id}`, operator);
      const { division }: CatalogProductResponse = response.data;
      if (!division) {
        throw new Error("This Product has nothing to divide.");
      }

      return division;
    };

    const save = (roles: Record<string, { role: string; look?: string }>, item = OIL) =>
      api.post(
        "/admin/catalog/roles",
        { decisions: [{ odoo_key: item.template.integration_key, roles }] },
        { ...operator, validateStatus: () => true },
      );

    it("divides a Product, and puts it together again with its old records", async () => {
      const whole = await firstProductOf(701);
      const before = await divisionOf(whole);
      expect(before).toMatchObject({
        facts: { name: "Aceite esencial", attributes: [{ name: "Flor/Olor" }, {}] },
        roles: {},
        products: [{ id: whole, title: "Aceite esencial" }],
        sharing: [{ facts: { name: "Bruma" } }],
      });

      expect(await save(OWN_SCENT)).toMatchObject({ status: 202 });
      expect(await finishedImport()).toMatchObject({ created: 2, updated: 1, problems: [] });
      const divided = await divisionOf(whole);
      expect(divided).toMatchObject({
        roles: OWN_SCENT,
        products: [
          { title: "Aceite esencial Lavanda", status: "draft" },
          { title: "Aceite esencial Limón", status: "draft" },
        ],
      });
      const { data } = await api.get(`/admin/products/${divided.products[1]?.id}`, operator);
      expect(data.product).toMatchObject({
        options: [{ title: "Formato" }],
        variants: expect.arrayContaining([
          expect.objectContaining({ sku: "SKU-7010" }),
          expect.objectContaining({ sku: "SKU-7011" }),
        ]),
      });

      await save({});
      expect(await finishedImport()).toMatchObject({ created: 0, updated: 3, problems: [] });
      expect(await divisionOf(whole)).toMatchObject({ products: before.products });
    });

    it("gives the stock of Odoo to the new Variants", async () => {
      odoo.free = { 7012: "9" };
      await save(OWN_SCENT);
      await finishedImport();
      const { products } = await divisionOf(await firstProductOf(701));
      const query = getContainer().resolve(ContainerRegistrationKeys.QUERY);
      const readStock = async () => {
        const { data } = await query.graph({
          entity: "variant",
          fields: ["inventory_items.inventory.location_levels.stocked_quantity"],
          filters: { product_id: products[0]?.id },
        });

        return data[0]?.inventory_items?.[0]?.inventory?.location_levels?.[0]?.stocked_quantity;
      };
      await api.post("/admin/odoo/stock", { keep_back: 1 }, operator);

      expect(await readStock()).toBe(8);
    });

    it("refuses roles that leave two Variants the same, and keeps what it had", async () => {
      const refused = await save({ 2: { role: "heading" } });

      expect(refused).toMatchObject({
        status: 400,
        data: {
          message: expect.stringContaining("Aceite esencial: “Formato” cannot be a heading"),
        },
      });
      expect(await divisionOf(await firstProductOf(701))).toMatchObject({ roles: {} });
    });
  },
});

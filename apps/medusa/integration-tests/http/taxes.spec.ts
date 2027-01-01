import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import type { LogResponse } from "~/api/admin/catalog/types";
import { allowIncomplete } from "~/catalog/publishing";
import { readCheckout } from "~/checkout/read-settings";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { onlyCreated } from "~/territory/created";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import type { SeededTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { odooItem, odooTaxes, startOdoo } from "../utils/odoo";
import { signInAsOperator } from "../utils/operator";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

const Priced = z.object({
  product: z.object({
    variants: z.array(
      z.object({ calculated_price: z.object({ calculated_amount_with_tax: z.number() }) }),
    ),
  }),
});

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let odoo: ReturnType<typeof startOdoo>;
    let seeded: SeededTerritory;
    let publishableKey: string;
    let operator: { headers: Record<string, string> };

    beforeEach(async () => {
      odoo = startOdoo();
      seeded = await seedTerritory(getContainer(), SPAIN_DECLARATION);
      ({ publishableKey } = await seedTerritoryProbe(getContainer(), seeded));
      operator = await signInAsOperator(getContainer(), api, {
        email: "operator@mze.store",
        password: "supersecret",
      });
    });

    afterEach(() => {
      odoo.stop();
    });

    const importNow = async () => {
      const catalog = getContainer().resolve<CatalogModuleService>(CATALOG_MODULE);
      await api.post("/admin/catalog/imports", {}, operator);
      await until(async () => (await catalog.latestImport())?.state !== "running");

      return catalog.latestImport();
    };

    /** One Product with these taxes, which a Shopper can see. */
    const sell = async (igic: number, iva: number) => {
      odoo.items = [odooItem(1, { position_taxes: odooTaxes(igic, iva) })];
      expect(await importNow()).toMatchObject({ state: "done", problems: [] });
      const { data } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "product",
          fields: ["id", "type.id", "type.value"],
          filters: { title: "Product 1" },
        });
      const product = onlyCreated(data, "Product");
      await allowIncomplete(() =>
        updateProductsWorkflow(getContainer()).run({
          input: { products: [{ id: product.id, status: ProductStatus.PUBLISHED }] },
        }),
      );

      return product;
    };

    /** What a Shopper pays for it, by Province. */
    const pricesOf = async (id: string) => {
      const prices: Record<string, number> = {};
      for (const province of ["es-gc", "es-tf", "es-m"]) {
        const { data } = await api.get(
          `/store/products/${id}?region_id=${seeded.regionId}&country_code=es&province=${province}&fields=*variants.calculated_price`,
          { headers: { "x-publishable-api-key": publishableKey } },
        );
        prices[province] = Number(
          onlyCreated(
            Priced.parse(data).product.variants,
            "Variant",
          ).calculated_price.calculated_amount_with_tax.toFixed(2),
        );
      }

      return prices;
    };

    it("charges the tax of Odoo in every Province, and moves with it", async () => {
      const { id, type } = await sell(3, 10);
      expect(type?.value).toBe("IGIC 3 % · IVA 10 %");
      expect(await pricesOf(id)).toEqual({ "es-gc": 10.3, "es-tf": 10.3, "es-m": 11 });

      expect((await sell(0, 4)).type?.value).toBe("IGIC 0 % · IVA 4 %");
      expect(await pricesOf(id)).toEqual({ "es-gc": 10, "es-tf": 10, "es-m": 10.4 });

      const { data } = await api.get("/admin/catalog/imports", operator);
      const log: LogResponse = data;
      expect(log.catalog_imports[0]?.products[0]?.lines).toEqual([
        expect.objectContaining({
          kind: "tax",
          before: "IGIC 3 % · IVA 10 %",
          after: "IGIC 0 % · IVA 4 %",
        }),
      ]);
    });

    it("puts right what somebody changed by hand", async () => {
      const { id, type } = await sell(3, 10);
      const taxes = getContainer().resolve(Modules.TAX);
      const [canary] = await taxes.listTaxRegions({ province_code: "es-tf" });
      const [reduced] = await taxes.listTaxRates({ tax_region_id: canary?.id, code: "igic-3" });
      await api.post(`/admin/tax-rates/${reduced?.id}`, { rate: 5 }, operator);
      await taxes.createTaxRates({
        tax_region_id: canary?.id ?? "",
        name: "By hand",
        code: "by-hand",
        rate: 20,
        rules: [
          { reference: "product", reference_id: id },
          { reference: "product_type", reference_id: type?.id ?? "" },
        ],
      });
      expect(await pricesOf(id)).toMatchObject({ "es-gc": 10.3, "es-tf": 12 });

      expect(await importNow()).toMatchObject({ state: "done", updated: 1 });
      expect(await pricesOf(id)).toEqual({ "es-gc": 10.3, "es-tf": 10.3, "es-m": 11 });
      expect(await importNow()).toMatchObject({ updated: 0, unchanged: 1 });
    });

    it("keeps the price of a delivery when its tax changes", async () => {
      await sell(3, 10);
      const before = (await readCheckout(getContainer())).response;
      odoo.deliveryTaxes = odooTaxes(3, 10);
      await importNow();

      const after = (await readCheckout(getContainer())).response;
      expect(after.settings).toEqual(before.settings);
      expect(after.taxes).toContainEqual({ province: "es-tf", name: "IGIC", percent: 3 });
      expect(after.taxes).toContainEqual({ province: "es-pm", name: "IVA", percent: 10 });
    });
  },
});

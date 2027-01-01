import { z } from "@medusajs/framework/zod";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { updateServiceZonesWorkflow } from "@medusajs/medusa/core-flows";
import { provinceCodeSchema, provinces as spanishProvinces } from "@mze-store/territory/spain";
import type { ProvinceCode } from "@mze-store/territory/spain";
import {
  CANARIAS_IGIC,
  CANARIAS_PROVINCES,
  CURRENCY,
  IPSI_PROVINCES,
  PENINSULAR_PROVINCES,
  PENINSULAR_VAT,
  SPAIN,
  SPAIN_DECLARATION,
} from "~/territory/spain";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { seedTerritory } from "~/territory/seed";
import type { SeededTerritory } from "~/territory/seed";
import { PROBE_OPTION, PROBE_PRICE, seedTerritoryProbe } from "~/territory/probe";
import type { SeededProbe } from "~/territory/probe";
import { giveFacts } from "../utils/facts";
import { signInAsOperator } from "../utils/operator";

jest.setTimeout(120 * 1000);

/** Madrid, a Province that the seed leaves to the country-level Tax Region. */
const PENINSULAR_PROVINCE: ProvinceCode = "es-m";
/** Santa Cruz de Tenerife, a Province with a Tax Region of its own. */
const CANARIAN_PROVINCE: ProvinceCode = "es-tf";

/**
 * The two prices that a freshly seeded database returns, written out and not
 * derived from the rates that the seed writes. A test that repeats the
 * arithmetic of the seed also repeats a typo in it.
 *
 * These two numbers say nothing about a live store. A rate is authoritative in
 * the database, an Operator edits it in the admin, and this suite never reads
 * that database. What the assertion protects is the shape of the model: two
 * Provinces, two regimes, one stored price.
 */
const PENINSULAR_PRICE = 121;
const CANARIAN_PRICE = 107;

type TerritoryEntity = "region" | "tax_region" | "service_zone";
type TerritoryQueryFilters = { readonly country_code?: string };
type RegionQueryRow = {
  readonly countries?: ReadonlyArray<{ readonly iso_2?: string | null } | null>;
  readonly currency_code?: string;
  readonly id?: string;
  readonly name?: string;
  readonly payment_providers?: ReadonlyArray<{ readonly id?: string } | null>;
};
type TaxRegionQueryRow = {
  readonly id?: string;
  readonly province_code?: string | null;
  readonly tax_rates?: ReadonlyArray<{
    readonly is_default?: boolean;
    readonly rate?: number;
  } | null>;
};
type ServiceZoneQueryRow = {
  readonly geo_zones: ReadonlyArray<{
    readonly country_code?: string | null;
    readonly id?: string;
    readonly province_code?: string | null;
    readonly type?: string;
  }>;
  readonly id?: string;
  readonly name?: string;
};
type TerritoryQueryRow = RegionQueryRow | TaxRegionQueryRow | ServiceZoneQueryRow;
type CountQueryEntity =
  | "api_key"
  | "geo_zone"
  | "product"
  | "sales_channel"
  | "shipping_option"
  | "stock_location";
type CountQueryRow = { readonly id?: string };
type AnyQueryRow = TerritoryQueryRow | CountQueryRow;

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let seeded: SeededTerritory;
    let probe: SeededProbe;

    // Both seeds run once, before the runner makes a snapshot of the database.
    // Each test therefore starts from the same seeded state, and no test can
    // affect another one.
    //
    // The probe is a fixture and the territory is policy, which is why they are
    // two calls. Only this suite and a development database get the probe.
    beforeAll(async () => {
      seeded = await seedTerritory(getContainer(), SPAIN_DECLARATION);
      probe = await seedTerritoryProbe(getContainer(), seeded);
    });

    async function graph(entity: "region", fields: Array<string>): Promise<Array<RegionQueryRow>>;
    async function graph(
      entity: "tax_region",
      fields: Array<string>,
      filters?: TerritoryQueryFilters,
    ): Promise<Array<TaxRegionQueryRow>>;
    async function graph(
      entity: "service_zone",
      fields: Array<string>,
    ): Promise<Array<ServiceZoneQueryRow>>;
    async function graph(
      entity: CountQueryEntity,
      fields: Array<string>,
    ): Promise<Array<CountQueryRow>>;
    async function graph(
      entity: TerritoryEntity | CountQueryEntity,
      fields: Array<string>,
      filters?: TerritoryQueryFilters,
    ): Promise<Array<AnyQueryRow>> {
      const query = getContainer().resolve(ContainerRegistrationKeys.QUERY);

      switch (entity) {
        case "region":
          return (await query.graph({ entity, fields })).data;
        case "tax_region":
          return (await query.graph({ entity, fields, filters })).data;
        case "service_zone":
          return (await query.graph({ entity, fields })).data;
        default:
          return (await query.graph({ entity, fields })).data;
      }
    }

    const priceIn = async (province: ProvinceCode, productId = probe.productId) => {
      const response = await api.get(
        `/store/products/${productId}` +
          `?region_id=${seeded.regionId}&country_code=${SPAIN}&province=${province}` +
          `&fields=*variants.calculated_price`,
        { headers: { "x-publishable-api-key": probe.publishableKey } },
      );

      return response.data.product.variants[0].calculated_price;
    };

    describe("Spanish territory", () => {
      describe("the model", () => {
        it("partitions the Spanish Province list into three disjoint policy sets", () => {
          const partition = [...PENINSULAR_PROVINCES, ...CANARIAS_PROVINCES, ...IPSI_PROVINCES];
          const referenceCodes = spanishProvinces.map(({ code }) => code);

          expect(partition).toHaveLength(referenceCodes.length);
          expect(new Set(partition)).toEqual(new Set(referenceCodes));
        });

        it("uses canonical Province codes throughout the Spanish Declaration", () => {
          const declaredProvinces = [
            ...SPAIN_DECLARATION.provinceRegimes.flatMap(({ provinces }) => provinces),
            ...SPAIN_DECLARATION.serviceZones.flatMap(({ provinces }) => provinces),
          ];

          for (const province of declaredProvinces) {
            expect(provinceCodeSchema.safeParse(province)).toMatchObject({ success: true });
          }
        });

        it("carries exactly one Region for Spain, with its currency and payment providers", async () => {
          const regions = await graph("region", [
            "id",
            "currency_code",
            "countries.iso_2",
            "payment_providers.id",
          ]);

          const spanish = regions.filter((region) =>
            region.countries?.some((country) => country?.iso_2 === SPAIN),
          );

          expect(spanish).toHaveLength(1);
          expect(spanish[0]!.currency_code).toEqual(CURRENCY);
          expect(spanish[0]!.payment_providers?.length ?? 0).toBeGreaterThan(0);
        });

        it("carries the peninsular VAT rate on the country and IGIC on each Canarian Province", async () => {
          const taxRegions = await graph(
            "tax_region",
            ["province_code", "tax_rates.rate", "tax_rates.is_default"],
            { country_code: SPAIN },
          );

          const rateOf = (provinceCode: ProvinceCode | null) =>
            taxRegions
              .find((region) => region.province_code === provinceCode)
              ?.tax_rates?.find((rate) => rate?.is_default)?.rate;

          expect(rateOf(null)).toEqual(PENINSULAR_VAT.rate);
          for (const province of CANARIAS_PROVINCES) {
            expect(rateOf(province)).toEqual(CANARIAS_IGIC.rate);
          }
        });

        it("leaves Ceuta and Melilla unseeded", async () => {
          const taxRegions = await graph("tax_region", ["province_code"], { country_code: SPAIN });

          const provinces = taxRegions.map((region) => region.province_code);

          for (const province of IPSI_PROVINCES) {
            expect(provinces).not.toContain(province);
          }
        });

        it("scopes every Service Zone to Provinces, keeping Canarias apart from the peninsula", async () => {
          const zones = await graph("service_zone", [
            "name",
            "geo_zones.type",
            "geo_zones.province_code",
          ]);

          const provincesOf = (zone: (typeof zones)[number]) =>
            zone.geo_zones.map((geoZone) => geoZone.province_code);
          const types = zones.flatMap((zone) => zone.geo_zones.map((geoZone) => geoZone.type));

          expect(zones).toHaveLength(3);
          // A country geo zone covers Canarias too, and that removes the split
          // that this model exists to make.
          expect(new Set(types)).toEqual(new Set(["province"]));

          expect(
            Object.fromEntries(zones.map((zone) => [zone.name, new Set(provincesOf(zone))])),
          ).toEqual({
            "Peninsula and Baleares": new Set(PENINSULAR_PROVINCES),
            Canarias: new Set(CANARIAS_PROVINCES),
            Shop: new Set(CANARIAS_PROVINCES),
          });
        });
      });

      describe("prices", () => {
        // The assertion that phase 2 exists to make. If this test fails,
        // ADR-0005 is wrong, and the storefront cannot use this territory model.
        it("shows a Canarian Shopper a different, correct tax-inclusive price from a peninsular one", async () => {
          const canarian = await priceIn(CANARIAN_PROVINCE);
          const peninsular = await priceIn(PENINSULAR_PROVINCE);

          expect(canarian.calculated_amount_with_tax).toBeCloseTo(CANARIAN_PRICE, 2);
          expect(peninsular.calculated_amount_with_tax).toBeCloseTo(PENINSULAR_PRICE, 2);

          // The Variant, the Region, and the stored price are the same. Only
          // the tax changed.
          expect(canarian.calculated_amount).toEqual(PROBE_PRICE);
          expect(peninsular.calculated_amount).toEqual(PROBE_PRICE);
        });

        // Nobody wants this price. The test records what an unseeded Province
        // does today, so that a new IPSI regime must come here and change it.
        it("charges peninsular VAT in Ceuta until IPSI is modelled", async () => {
          const ceuta = await priceIn("es-ce");

          expect(ceuta.calculated_amount_with_tax).toBeCloseTo(PENINSULAR_PRICE, 2);
        });
      });

      describe("payments", () => {
        it("lists Stripe for the Spain Region in the Store API", async () => {
          const response = await api.get(`/store/payment-providers?region_id=${seeded.regionId}`, {
            headers: { "x-publishable-api-key": probe.publishableKey },
          });

          expect(response.status).toEqual(200);
          expect(response.data.payment_providers.map(({ id }: { id: string }) => id)).toContain(
            "pp_stripe_stripe",
          );
        });
      });

      describe("an Operator", () => {
        it("creates a Variant in the admin and reads both prices back", async () => {
          const operator = await signInAsOperator(getContainer(), api, {
            email: "operator@mze.store",
            password: "supersecret",
          });

          const created = await api.post(
            "/admin/products",
            {
              title: "Operator probe",
              description: "A second stand-in, made in the admin.",
              images: [{ url: "https://images.example/probe.jpg" }],
              shipping_profile_id: seeded.shippingProfileId,
              sales_channels: [{ id: seeded.salesChannelId }],
              options: [{ title: PROBE_OPTION.title, values: [PROBE_OPTION.value] }],
              variants: [
                {
                  title: PROBE_OPTION.value,
                  options: { [PROBE_OPTION.title]: PROBE_OPTION.value },
                  manage_inventory: false,
                  prices: [{ amount: PROBE_PRICE, currency_code: CURRENCY }],
                },
              ],
            },
            operator,
          );

          const productId = created.data.product.id;
          // The shop publishes only what Odoo knows, and an import writes this down.
          await getContainer().resolve<CatalogModuleService>(CATALOG_MODULE).createCatalogMappings({
            kind: "product",
            odoo_id: 1,
            odoo_key: "operator-probe",
            medusa_id: productId,
          });
          await giveFacts(getContainer(), productId);
          await api.post(`/admin/products/${productId}`, { status: "published" }, operator);

          // The admin shows an Operator one stored price, without tax. The
          // Store API computes the two prices that a Shopper sees, and the two
          // reads that follow therefore go through it.
          const admin = await api.get(
            `/admin/products/${productId}?fields=*variants.prices`,
            operator,
          );

          expect(admin.data.product.variants[0].prices[0].amount).toEqual(PROBE_PRICE);

          const canarian = await priceIn(CANARIAN_PROVINCE, productId);
          const peninsular = await priceIn(PENINSULAR_PROVINCE, productId);

          expect(canarian.calculated_amount_with_tax).toBeCloseTo(CANARIAN_PRICE, 2);
          expect(peninsular.calculated_amount_with_tax).toBeCloseTo(PENINSULAR_PRICE, 2);
        });
      });

      describe("running the seed twice", () => {
        it("creates no second Region, Tax Region, or Service Zone", async () => {
          const count = async () => ({
            regions: (await graph("region", ["id"])).length,
            taxRegions: (await graph("tax_region", ["id"])).length,
            serviceZones: (await graph("service_zone", ["id"])).length,
            geoZones: (await graph("geo_zone", ["id"])).length,
            shippingOptions: (await graph("shipping_option", ["id"])).length,
            salesChannels: (await graph("sales_channel", ["id"])).length,
            stockLocations: (await graph("stock_location", ["id"])).length,
            products: (await graph("product", ["id"])).length,
            apiKeys: (await graph("api_key", ["id"])).length,
          });

          const before = await count();
          const again = await seedTerritory(getContainer(), SPAIN_DECLARATION);
          const probeAgain = await seedTerritoryProbe(getContainer(), again);

          expect(await count()).toEqual(before);
          expect(again).toEqual(seeded);
          expect(probeAgain).toEqual(probe);
        });

        // The seed runs on every deploy, so this is the property production
        // needs: an Operator who stops shipping to a Province is not undone by
        // the next release. The seed cannot tell that removal from a gap it
        // never filled, so it leaves an existing zone alone.
        it("leaves a Province an Operator removed from a Service Zone removed", async () => {
          const zoneWith = async (province: ProvinceCode) => {
            const zones = await graph("service_zone", [
              "id",
              "name",
              "geo_zones.id",
              "geo_zones.province_code",
            ]);

            return zones.find(
              (zone) =>
                zone.name === "Canarias" &&
                zone.geo_zones.some((geoZone) => geoZone.province_code === province),
            );
          };

          const canarian = (await zoneWith(CANARIAN_PROVINCE))!;
          const kept = canarian.geo_zones.filter(
            (geoZone) => geoZone.province_code !== CANARIAN_PROVINCE,
          );

          await updateServiceZonesWorkflow(getContainer()).run({
            input: {
              selector: { id: canarian.id },
              update: { geo_zones: kept.map((geoZone) => ({ id: z.string().parse(geoZone.id) })) },
            },
          });

          await seedTerritory(getContainer(), SPAIN_DECLARATION);

          expect(await zoneWith(CANARIAN_PROVINCE)).toBeUndefined();
        });
      });
    });
  },
});

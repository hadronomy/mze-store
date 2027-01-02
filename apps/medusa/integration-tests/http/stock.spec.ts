import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import type { OdooModuleService } from "~/modules/odoo";
import { ODOO_MODULE } from "~/modules/odoo";
import { followOdoo } from "~/odoo/follow";
import { noteStock } from "~/stock/reading";
import { onlyCreated } from "~/territory/created";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { bringStockWorkflow } from "~/workflows/bring-stock";
import { odooItem, odooVariant, startOdoo } from "../utils/odoo";
import { signInAsOperator } from "../utils/operator";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000);

/** Four Variants, by what Odoo says about them. */
const PLENTY = 4010;
const SCARCE = 4020;
const UNCOUNTED = 4030;
const UNSOLD = 4040;

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let odoo: ReturnType<typeof startOdoo>;
    let operator: { headers: Record<string, string> };

    const bring = () => bringStockWorkflow(getContainer()).run();
    const record = () => getContainer().resolve<OdooModuleService>(ODOO_MODULE).stock();

    const inventory = () => getContainer().resolve(Modules.INVENTORY);

    const itemIdOf = async (variantId: number) =>
      onlyCreated(
        await inventory().listInventoryItems({ sku: `SKU-${variantId}` }),
        `Inventory Item of Variant ${variantId}`,
      ).id;
    const levelOf = async (variantId: number) => {
      const [level] = await inventory().listInventoryLevels({
        inventory_item_id: await itemIdOf(variantId),
      });

      return level;
    };
    /** What a Shopper can buy. */
    const forSale = async (...variantIds: ReadonlyArray<number>) => {
      const levels = await Promise.all(variantIds.map(levelOf));

      return levels.map((level) => level && Number(level.available_quantity));
    };

    const reserve = async (variantId: number, quantity: number) => {
      const level = await levelOf(variantId);
      await inventory().createReservationItems([
        {
          inventory_item_id: await itemIdOf(variantId),
          location_id: String(level?.location_id),
          quantity,
        },
      ]);
    };

    beforeEach(async () => {
      await seedTerritory(getContainer(), SPAIN_DECLARATION);
      operator = await signInAsOperator(getContainer(), api, {
        email: "marta@mze.store",
        password: "supersecret",
      });
      odoo = startOdoo();
      odoo.items = [
        odooItem(401, {}, [odooVariant(PLENTY)]),
        odooItem(402, {}, [odooVariant(SCARCE)]),
        odooItem(403, {}, [odooVariant(UNCOUNTED)]),
        odooItem(404, {}, [odooVariant(UNSOLD)]),
      ];
      odoo.free = { [PLENTY]: "12.7500", [SCARCE]: "3.0000", [UNCOUNTED]: null };
      await followOdoo(getContainer());
      // An import notes its change before the first Product exists, so the change alone is too early.
      await until(async () => {
        const { data } = await api.get("/admin/odoo", operator);

        return data.latest_change !== null && !data.is_checking;
      });
      odoo.items = odoo.items.map(({ variants: [variant], ...item }) => ({
        ...item,
        variants: [{ ...variant, sale_ok: variant.id !== UNSOLD }],
      }));
    });

    afterEach(() => {
      odoo.stop();
    });

    it("sells what is free in Odoo, without the piece that stays for the till", async () => {
      expect(await forSale(PLENTY)).toEqual([undefined]);
      await bring();
      expect(await forSale(PLENTY, SCARCE, UNCOUNTED, UNSOLD)).toEqual([11, 2, 0, 0]);
      expect(await record()).toMatchObject({
        read_at: expect.any(Date),
        reason: null,
        changed_count: 4,
        uncounted_count: 1,
      });

      const { changed_at: firstChange } = await record();
      await bring();
      expect((await record()).changed_at).toEqual(firstChange);

      odoo.free = { ...odoo.free, [PLENTY]: "11.0000", [SCARCE]: "-1.0000" };
      await bring();
      expect(await forSale(PLENTY, SCARCE)).toEqual([10, 0]);
      expect(await record()).toMatchObject({ changed_count: 2 });
    });

    it("leaves as many pieces for the till as an Operator decides", async () => {
      const keepBack = (pieces: number) =>
        api.post("/admin/odoo/stock", { keep_back: pieces }, operator);
      expect((await api.get("/admin/odoo", operator)).data.stock).toMatchObject({
        state: "unread",
        is_live: false,
        keep_back: 1,
      });

      const { data } = await keepBack(3);
      expect(await forSale(PLENTY, SCARCE)).toEqual([9, 0]);
      expect(data.stock).toMatchObject({
        state: "following",
        keep_back: 3,
        latest_change: { variant_count: 4 },
        uncounted_count: 1,
        stopped_count: 0,
        shortages: [],
      });
      await keepBack(0);
      expect(await forSale(PLENTY, SCARCE)).toEqual([12, 3]);

      for (const wrong of [-1, 1.5, 100]) {
        await expect(keepBack(wrong)).rejects.toMatchObject({ response: { status: 400 } });
      }
    });

    it("keeps every promise when the till sells the same piece", async () => {
      await bring();
      await reserve(SCARCE, 2);
      odoo.free = { ...odoo.free, [SCARCE]: "0.0000" };
      await bring();

      expect(await levelOf(SCARCE)).toMatchObject({ stocked_quantity: 2, reserved_quantity: 2 });
      expect(await forSale(SCARCE)).toEqual([0]);
    });

    it("stops the scarce Variants when Odoo is silent for a quarter of an hour", async () => {
      await bring();
      odoo.isDown = true;
      await bring();
      expect(await forSale(PLENTY, SCARCE)).toEqual([11, 2]);

      await noteStock(getContainer(), { read_at: minutesAgo(16) });
      await bring();
      expect(await forSale(PLENTY, SCARCE)).toEqual([11, 0]);
      expect(await record()).toMatchObject({ reason: expect.stringContaining("502") });
      const { data } = await api.get("/admin/odoo", operator);
      expect(data.stock).toMatchObject({ state: "blind", stopped_count: 1 });
      const bells = await api.get("/admin/notifications?channel=feed", operator);
      expect(
        bells.data.notifications.map((bell: { data: { title: string } }) => bell.data.title),
      ).toContain("1 variante con pocas unidades no está a la venta");

      await reserve(PLENTY, 9);
      await bring();
      expect(await forSale(PLENTY)).toEqual([0]);

      odoo.isDown = false;
      await bring();
      expect(await forSale(PLENTY, SCARCE)).toEqual([2, 2]);
      expect(await record()).toMatchObject({ reason: null });
    });

    it("does not let a slow Stock Reading bring back a piece that is gone", async () => {
      odoo.slowMs = 400;
      const slow = bring();
      await until(async () => odoo.stockReadings === 1);
      odoo.slowMs = 0;
      odoo.free = { ...odoo.free, [PLENTY]: "5.0000" };
      await Promise.all([slow, bring()]);

      expect(await forSale(PLENTY)).toEqual([4]);
    });

    describe("the Stock Signal", () => {
      const signal = (secret: string) =>
        api.post("/hooks/odoo", undefined, { headers: { Authorization: `Bearer ${secret}` } });
      const SECRET = process.env["ODOO_SIGNAL_SECRET"] ?? "";

      it("brings what the till sold at once, and many signals bring few readings", async () => {
        await bring();
        const before = odoo.stockReadings;
        odoo.free = { ...odoo.free, [PLENTY]: "7.0000" };
        expect(await signal(SECRET)).toMatchObject({ status: 202 });
        await until(async () => (await forSale(PLENTY))[0] === 6);

        for (const left of [6, 5, 4, 3, 2]) {
          odoo.free = { ...odoo.free, [PLENTY]: `${left}.0000` };
          await signal(SECRET);
        }
        await until(async () => (await forSale(PLENTY))[0] === 1);
        expect(odoo.stockReadings - before).toBeLessThanOrEqual(3);
        const { changed_at } = await record();
        await until(async () => Number((await record()).signalled_at) >= Number(changed_at));
      });

      it("hears only Odoo", async () => {
        const before = odoo.stockReadings;
        const refused = { response: { status: 401 } };
        await expect(signal("another-secret")).rejects.toMatchObject(refused);
        await expect(api.post("/hooks/odoo")).rejects.toMatchObject(refused);
        expect(odoo.stockReadings).toBe(before);
      });
    });

    it("refuses a number that an Operator types, and a Variant without a count", async () => {
      await bring();
      const level = await levelOf(PLENTY);
      await expect(
        api.post(
          `/admin/inventory-items/${level?.inventory_item_id}/location-levels/${level?.location_id}`,
          { stocked_quantity: 99 },
          operator,
        ),
      ).rejects.toMatchObject({
        response: { data: { message: expect.stringContaining("The stock comes from Odoo") } },
      });

      const { data } = await api.get(
        "/admin/products?q=Product 401&fields=id,variants.id",
        operator,
      );
      const [product] = data.products;
      for (const change of [{ manage_inventory: false }, { allow_backorder: true }]) {
        await expect(
          api.post(
            `/admin/products/${product.id}/variants/${product.variants[0].id}`,
            change,
            operator,
          ),
        ).rejects.toMatchObject({
          response: { data: { message: expect.stringContaining("only what Odoo counts") } },
        });
      }
      expect(await forSale(PLENTY)).toEqual([11]);
    });
  },
});

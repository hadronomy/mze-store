import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Shop } from "@mze-store/catalog";
import { AuthenticationFailed, TransportFailed, UnexpectedStatus } from "@mze-store/odoo-bridge";
import { Cause } from "effect";
import { setTimeout as sleep } from "node:timers/promises";
import type { LogResponse } from "~/api/admin/catalog/types";
import type { OdooResponse } from "~/api/admin/odoo/types";
import type { CatalogModuleService } from "~/modules/catalog";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { OdooModuleService } from "~/modules/odoo";
import { ODOO_MODULE } from "~/modules/odoo";
import type { Contact } from "~/modules/odoo/service";
import { alertsAbout } from "~/odoo/alerts";
import { checkOf } from "~/odoo/contact";
import { followOdoo } from "~/odoo/follow";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { odooItem, odooVariant, startOdoo } from "../utils/odoo";
import { giveFacts } from "../utils/facts";
import { signInAsOperator } from "../utils/operator";
import { startResend } from "../utils/resend";

jest.setTimeout(120 * 1000);

type Failure = AuthenticationFailed | Shop.ShopFailed | TransportFailed | UnexpectedStatus;

const at = (minute: number) => new Date(Date.UTC(2026, 11, 31, 12, minute));

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let odoo: ReturnType<typeof startOdoo>;
    let resend: Awaited<ReturnType<typeof startResend>>;
    let operator: { headers: Record<string, string> };

    beforeAll(async () => {
      await seedTerritory(getContainer(), SPAIN_DECLARATION);
      resend = await startResend();
    });

    afterAll(async () => {
      await resend.stop();
    });

    beforeEach(async () => {
      odoo = startOdoo();
      operator = await signInAsOperator(getContainer(), api, {
        email: "marta@mze.store",
        password: "supersecret",
      });
    });

    afterEach(() => {
      odoo.stop();
    });

    const read = async (): Promise<OdooResponse> => (await api.get("/admin/odoo", operator)).data;
    const log = async (): Promise<LogResponse["catalog_imports"]> =>
      (await api.get("/admin/catalog/imports", operator)).data.catalog_imports;

    const settled = async () => {
      for (;;) {
        const now = await read();
        if (!now.is_checking) {
          return now;
        }
        await sleep(50);
      }
    };

    /** What the clock does every five minutes. */
    const check = async () => {
      await followOdoo(getContainer());

      return settled();
    };

    it("imports what changed, and says nothing about a check that found nothing", async () => {
      expect(await read()).toMatchObject({ status: { state: "unknown" }, latest_change: null });
      odoo.items = [odooItem(301), odooItem(302)];

      const first = await check();
      expect(first).toMatchObject({
        status: { state: "answered" },
        next_check_at: expect.any(String),
        latest_change: { product_count: 2 },
        day: { stretches: [{ state: "answered" }], changes: [{ product_count: 2 }] },
      });
      await check();
      const third = await check();
      expect(third.status).toMatchObject({ since: first.day.stretches[0]?.from });
      expect(third.day.stretches).toHaveLength(1);

      expect(await log()).toMatchObject([{ is_automatic: true, operator: null, product_count: 2 }]);
      const catalog = getContainer().resolve<CatalogModuleService>(CATALOG_MODULE);
      expect(await catalog.listCatalogImports()).toHaveLength(2);
    });

    it("says since when Odoo refuses, and follows it again with no help", async () => {
      await check();
      odoo.refusesKey = true;
      const { status } = await check();
      expect(status).toMatchObject({
        state: "stuck",
        reason: "Odoo rejected the Service User API key.",
      });
      expect((await check()).status).toMatchObject({ state: "stuck" });
      expect(await log()).toMatchObject([{ state: "failed", is_automatic: true }]);

      odoo.refusesKey = false;
      const { status: after, day } = await check();
      expect(after).toMatchObject({ state: "answered" });
      expect(day.stretches.map(({ state }) => state)).toEqual(["answered", "stuck", "answered"]);
      expect(await log()).toEqual([]);
    });

    it("stops when an Operator wants it, and checks at once when it goes on", async () => {
      await check();
      const switchTo = async (automatic: boolean): Promise<OdooResponse> =>
        (await api.post("/admin/odoo", { automatic }, operator)).data;

      expect(await switchTo(false)).toMatchObject({
        status: { state: "off", operator: "marta@mze.store", is_undo: false },
        next_check_at: null,
      });
      odoo.items = [odooItem(303)];
      await check();
      expect(await log()).toEqual([]);

      await switchTo(true);
      expect(await settled()).toMatchObject({
        status: { state: "answered" },
        latest_change: { product_count: 1 },
      });
    });

    it("does not bring back what an Operator just undid", async () => {
      odoo.items = [odooItem(304)];
      await check();
      odoo.items = [odooItem(304, {}, [odooVariant(3040, { price: "12.00" })])];
      await check();
      const [latest] = await log();

      await api.post(`/admin/catalog/imports/${latest?.id}/undo`, {}, operator);
      expect(await settled()).toMatchObject({ status: { state: "off", is_undo: true } });
      await check();
      expect(await log()).toMatchObject([{ undoes: latest?.id }, { id: latest?.id }, {}]);
    });

    it("lets an approval wait for an automatic import, and not for another Operator", async () => {
      const catalog = getContainer().resolve<CatalogModuleService>(CATALOG_MODULE);
      const approve = () =>
        api.post(
          "/admin/catalog/imports",
          { approve: [{ variant_id: "variant_any", price: 1 }] },
          operator,
        );

      const { record: automatic } = await catalog.beginImport(null);
      const approval = approve();
      await sleep(300);
      await catalog.failImport(automatic.id, "The test ends it.");
      expect((await approval).status).toBe(202);
      await settled();
      const { data } = await api.get("/admin/catalog/imports/latest", operator);
      expect(data.catalog_import).toMatchObject({ is_automatic: false, state: "done" });

      const { record: other } = await catalog.beginImport("user_other");
      await expect(approve()).rejects.toMatchObject({ response: { status: 409 } });
      await catalog.failImport(other.id, "The test ends it.");
    });

    describe("the alerts", () => {
      const bells = async (): Promise<ReadonlyArray<string>> => {
        const { data } = await api.get("/admin/notifications?channel=feed", operator);

        return data.notifications.map((bell: { data: { title: string } }) => bell.data.title);
      };
      const lastFor = async (ms: number) => {
        const contacts = getContainer().resolve<OdooModuleService>(ODOO_MODULE);
        const current = await contacts.currentContact();
        await contacts.updateOdooContacts({
          id: current?.id,
          since: new Date(Date.now() - ms),
        });
      };
      const settledAlerts = async () => {
        await check();
        // The alerts go out after the import has ended.
        await sleep(300);
      };

      it("rings once for a problem, and writes one email when it lasts", async () => {
        odoo.refusesKey = true;
        await settledAlerts();
        expect(await bells()).toEqual(["El catálogo no se actualiza desde Odoo"]);
        expect(await resend.inboxOf("marta@mze.store")).toHaveLength(0);

        await lastFor(5 * 60 * 1000);
        await settledAlerts();
        await settledAlerts();
        expect(await bells()).toHaveLength(1);
        expect(await resend.inboxOf("marta@mze.store")).toMatchObject([
          {
            subject: "El catálogo no se actualiza desde Odoo",
            text: expect.stringContaining("Odoo rejected the Service User API key."),
          },
        ]);
      });

      it("tells what an automatic import left for an Operator", async () => {
        const costs = (price: string) => [odooItem(305, {}, [odooVariant(3050, { price })])];
        odoo.items = costs("10.00");
        await settledAlerts();
        const { data } = await api.get("/admin/products?fields=id", operator);
        await giveFacts(getContainer(), data.products[0].id);
        await api.post(
          `/admin/products/${data.products[0].id}`,
          {
            description: "A gel for dry skin.",
            images: [{ url: "https://images.example/gel.jpg" }],
            status: "published",
          },
          operator,
        );

        odoo.items = costs("1.00");
        await settledAlerts();
        await settledAlerts();
        expect(await bells()).toEqual(["1 cambio espera tu revisión"]);
      });
    });

    it("writes no email about a short silence", () => {
      const stretch = {
        id: "ocon_1",
        state: "silent",
        since: at(0),
        ended_at: null,
        reason: "The Odoo request exceeded its timeout.",
      } as Contact;
      const channels = (seen: number) =>
        alertsAbout({ ...stretch, seen_at: at(seen) }, [
          { id: "user_1", email: "a@mze.store" },
        ]).map(({ channel }) => channel);

      expect(channels(55)).toEqual(["feed"]);
      expect(channels(60)).toEqual(["feed", "email"]);
    });

    it("keeps one row for each stretch, and none for a time when Medusa was away", async () => {
      const contacts = getContainer().resolve<OdooModuleService>(ODOO_MODULE);
      const silent = { state: "silent", reason: "The Odoo request exceeded its timeout." } as const;
      for (const minute of [0, 5, 10]) {
        await contacts.noteCheck({ state: "answered" }, at(minute));
      }
      await contacts.noteCheck(silent, at(15));
      await contacts.noteCheck({ ...silent, reason: "Odoo returned nothing." }, at(20));
      await contacts.noteCheck({ state: "answered" }, at(25));
      await contacts.noteCheck({ state: "answered" }, at(55));
      await contacts.switchOff({ operatorId: "user_marta", undid: null }, at(58));
      await contacts.noteCheck({ state: "answered" }, at(59));

      expect(await contacts.contactsSince(at(0))).toMatchObject([
        { state: "answered", since: at(0), seen_at: at(10), ended_at: at(15) },
        { state: "silent", since: at(15), ended_at: at(25), reason: "Odoo returned nothing." },
        { state: "answered", since: at(25), ended_at: at(25) },
        { state: "answered", since: at(55), ended_at: at(58) },
        { state: "off", since: at(58), ended_at: null, operator_id: "user_marta" },
      ]);
      expect(await contacts.contactsSince(at(30))).toHaveLength(2);
    });

    it("knows a failure that can pass from one that needs a person", () => {
      const stateAfter = (error: Failure) => checkOf(Cause.fail(error), error.message).state;

      expect(stateAfter(new TransportFailed())).toBe("silent");
      expect(stateAfter(new UnexpectedStatus({ status: 503 }))).toBe("silent");
      expect(stateAfter(new AuthenticationFailed({ status: 401 }))).toBe("stuck");
      expect(stateAfter(new Shop.ShopFailed({ message: "Two records have one SKU." }))).toBe(
        "stuck",
      );
    });

    it("lets only an Operator look and switch", async () => {
      const refused = { response: { status: 401 } };
      await expect(api.get("/admin/odoo")).rejects.toMatchObject(refused);
      await expect(api.post("/admin/odoo", { automatic: false })).rejects.toMatchObject(refused);
    });
  },
});

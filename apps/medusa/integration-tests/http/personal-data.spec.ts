import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import type { ErasuresResponse, PersonalDataResponse } from "~/erasure/types";
import forget from "~/jobs/forget";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";
import { openShop } from "../utils/open-shop";
import { signInAsOperator } from "../utils/operator";
import { IN_TENERIFE } from "../utils/shopper";
import { signInFrom } from "../utils/team";

jest.setTimeout(120 * 1000);

const ANA = "ana@example.com";

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shop: Awaited<ReturnType<typeof openShop>>;
    let marta: Awaited<ReturnType<typeof signInFrom>>;
    let nuria: Awaited<ReturnType<typeof signInFrom>>;
    let owner: Awaited<ReturnType<typeof signInAsOperator>>;
    let ana: string;

    beforeEach(async () => {
      shop = await openShop(getContainer(), api.defaults.baseURL ?? "");
      marta = await signInFrom(getContainer(), api, "Tienda");
      nuria = await signInFrom(getContainer(), api, "Gestión");
      owner = await signInAsOperator(getContainer(), api, {
        email: "owner@example.com",
        password: "supersecret",
      });
      await shop.startBuying(ANA, IN_TENERIFE, "Envío a domicilio");
      const [customer] = await getContainer()
        .resolve(Modules.CUSTOMER)
        .listCustomers({ email: ANA });
      ana = customer?.id ?? "";
    });
    afterEach(() => shop.close());

    const read = async (who = owner): Promise<PersonalDataResponse> =>
      (await api.get(`/admin/customers/${ana}/erasure`, who)).data;
    const list = async (): Promise<ErasuresResponse> =>
      (await api.get("/admin/erasures", nuria)).data;
    const refused = (status: number, words: string) => ({
      response: { status, data: { message: expect.stringContaining(words) } },
    });

    it("counts what the shop has, asks for a person, and writes it in the register", async () => {
      expect(await read(nuria)).toMatchObject({
        has: { customers: 1, carts: 1, orders: 0, emails: 0 },
        open_orders: [],
        erasure: null,
      });
      const { data } = await api.post(`/admin/customers/${ana}/erasure`, { email: ANA }, owner);
      expect(data.erasure).toMatchObject({ state: "waiting", waits_for: [] });
      const letter = await shop.emailAbout(ANA, "Borraremos");
      // She never bought, so nothing stays and the letter promises no copy.
      expect(letter.text).not.toContain("Qué guardamos");

      const { erasures, count, copies } = await list();
      expect({ count, copies }).toEqual({ count: 1, copies: 0 });
      expect(erasures).toEqual([
        expect.objectContaining({
          state: "waiting",
          customer_id: ana,
          email: ANA,
          by: "owner@example.com",
          has_copy: false,
        }),
      ]);

      await api.delete(`/admin/customers/${ana}/erasure`, owner);
      expect((await list()).erasures).toEqual([expect.objectContaining({ state: "stopped" })]);
      expect((await read()).erasure).toBeNull();
    });

    it("erases nobody when the Operator is on the page of somebody else", async () => {
      const ask = (email: string) => api.post(`/admin/customers/${ana}/erasure`, { email }, owner);

      await expect(ask("luis@example.com")).rejects.toMatchObject(
        refused(400, "luis@example.com is another person"),
      );
      await expect(ask("")).rejects.toMatchObject({ response: { status: 400 } });
      expect((await read()).erasure).toBeNull();
      // Nobody writes an email twice in the same way.
      expect((await ask(" Ana@Example.com ")).data.erasure).toMatchObject({ state: "waiting" });
    });

    it("says nothing about a person who is gone", async () => {
      const { data } = await api.post(`/admin/customers/${ana}/erasure`, { email: ANA }, owner);
      await getContainer()
        .resolve<ErasureModuleService>(ERASURE_MODULE)
        .updateErasureRequests({ id: data.erasure.id, due_at: new Date() });
      await forget(getContainer());

      expect(Object.values((await read()).has).every((count) => count === 0)).toBe(true);
      expect((await list()).erasures).toEqual([
        expect.objectContaining({ state: "done", email: null, ended_at: expect.any(String) }),
      ]);
      await expect(
        api.post(`/admin/customers/${ana}/erasure`, { email: ANA }, owner),
      ).rejects.toMatchObject(refused(404, "forgot this person already"));
    });

    it("gives the person their data in one page", async () => {
      const order = await shop.buy(ANA, IN_TENERIFE, "Envío a domicilio");
      const { data, headers } = await api.post(`/admin/customers/${ana}/data`, {}, owner);

      expect(headers["content-disposition"]).toMatch(/^attachment; filename="tus-datos-.*\.html"$/);
      expect(data).toContain("Calle Ejemplo 12");
      expect(data).toContain(String(order.display_id));
      expect(data).toContain("1 × Jabón de aloe vera");
      expect(data).not.toMatch(/undefined|null|\[object/);
    });

    it("keeps each thing for who may do it", async () => {
      await expect(read(marta)).rejects.toMatchObject(refused(403, "See Customers"));
      for (const ask of [
        () => api.post(`/admin/customers/${ana}/erasure`, { email: ANA }, nuria),
        () => api.post(`/admin/customers/${ana}/data`, {}, nuria),
      ]) {
        await expect(ask()).rejects.toMatchObject({ response: { status: 403 } });
      }
      await expect(api.post("/admin/erasures/erase_1/copy", {}, nuria)).rejects.toMatchObject({
        response: { status: 403 },
      });
      await expect(api.post("/admin/erasures/erase_1/copy", {}, owner)).rejects.toMatchObject(
        refused(404, "no Sealed Copy"),
      );
      await expect(api.delete(`/admin/customers/${ana}`, owner)).rejects.toMatchObject(
        refused(400, "use Erase on the Personal data card"),
      );
    });
  },
});

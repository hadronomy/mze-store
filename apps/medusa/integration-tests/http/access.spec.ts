import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { createProductsWorkflow } from "@medusajs/medusa/core-flows";
import { onlyCreated } from "~/territory/created";
import { ACCESS_MODULE } from "~/modules/access";
import { openShop } from "../utils/open-shop";
import { signInAsOperator } from "../utils/operator";
import { signInFrom } from "../utils/team";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shop: Awaited<ReturnType<typeof openShop>>;
    let marta: Awaited<ReturnType<typeof signInFrom>>;
    let nuria: Awaited<ReturnType<typeof signInFrom>>;
    let owner: Awaited<ReturnType<typeof signInAsOperator>>;

    beforeAll(async () => {
      shop = await openShop(getContainer(), api.defaults.baseURL);
    });
    beforeEach(async () => {
      marta = await signInFrom(getContainer(), api, "Tienda");
      nuria = await signInFrom(getContainer(), api, "Gestión");
      owner = await signInAsOperator(getContainer(), api, {
        email: "owner@example.com",
        password: "supersecret",
      });
    });
    afterAll(() => shop?.close());

    const access = () => getContainer().resolve(ACCESS_MODULE);
    const refused = (words: string, type = "access_refused") => ({
      response: { status: 403, data: { type, message: expect.stringContaining(words) } },
    });

    const aDraft = async () => {
      const { result } = await createProductsWorkflow(getContainer()).run({
        input: {
          products: [{ title: "Jabón", options: [{ title: "Peso", values: ["100 g"] }] }],
        },
      });
      return onlyCreated(result, "Product");
    };

    it("lets each group do its own work", async () => {
      await api.get("/admin/orders", marta);
      await api.get("/admin/products", marta);
      await api.get("/admin/customers", nuria);
      await expect(api.get("/admin/customers", marta)).rejects.toMatchObject(
        refused("“See Customers and their Orders”. Ask somebody in Gestión or Administradores."),
      );
      await expect(api.get("/admin/api-keys", nuria)).rejects.toMatchObject(
        refused("“People, groups and keys”. Ask somebody in Administradores."),
      );
      await api.get("/admin/api-keys", owner);
    });

    it("closes an address that no Ability opens, except for the owners", async () => {
      await expect(api.get("/admin/workflows-executions", nuria)).rejects.toMatchObject(
        refused("Only an administrator can do this."),
      );
      await api.get("/admin/workflows-executions", owner);
    });

    it.each(["/ADMIN/customers", "/admin/Customers", "/admin//customers", "/admin/customers/"])(
      "does not open %s to somebody who cannot see Customers",
      async (path) => {
        const { status } = await api.get(path, { ...marta, validateStatus: () => true });
        expect([403, 404]).toContain(status);
      },
    );

    it("does not show private data through a link", async () => {
      await api.get("/admin/regions?fields=id,name", marta);
      await expect(
        api.get("/admin/regions?fields=%2Borders.customer.email", {
          headers: (await signInFrom(getContainer(), api, "Almacén")).headers,
        }),
      ).rejects.toMatchObject(refused("private data"));
    });

    it("finds only what somebody can also see", async () => {
      const found = async (who: { headers: Record<string, string> }, entity: string) =>
        (await api.get(`/admin/search?q=a&entity=${entity}`, who)).data.results.map(
          ({ entity: name }: { entity: string }) => name,
        );
      expect(await found(marta, "order,customer,promotion")).toEqual(["order"]);
      expect(await found(nuria, "order,customer")).toEqual(["order", "customer"]);
      expect(await found(marta, "customer")).toEqual([]);
    });

    it("lets a writer save a form that sends the same status", async () => {
      const writer = { headers: marta.headers };
      await access().createAccessPolicies({
        version: 1,
        groups: { Tienda: ["products.write"] },
        operator_id: "user_1",
      });
      const { id, status } = await aDraft();
      await api.post(`/admin/products/${id}`, { subtitle: "Suave", status }, writer);
      await expect(
        api.post(`/admin/products/${id}`, { status: "published" }, writer),
      ).rejects.toMatchObject(refused("“Publish and take down”"));
      await expect(
        api.post(`/admin/products/${id}`, { variants: [] }, writer),
      ).rejects.toMatchObject(refused("“Make Products, change prices”"));
    });

    it("asks for the passkey again before a large step", async () => {
      await expect(
        api.post("/admin/payments/pay_1/refund", { amount: 1 }, nuria),
      ).rejects.toMatchObject(refused("Use your passkey again", "proof_needed"));
      await expect(
        api.post("/admin/payments/pay_1/refund", { amount: 1 }, marta),
      ).rejects.toMatchObject(refused("“Cancel, or give money back”"));
    });

    it("ends the access of a person at once", async () => {
      await api.get("/admin/orders", marta);
      await access().updateAccessOperators({ id: marta.id, is_active: false });
      await expect(api.get("/admin/orders", marta)).rejects.toMatchObject(
        refused("Your access to the shop ended"),
      );
    });

    it("gives an Ability until a time", async () => {
      const lend = (end: Date) =>
        access().createAccessLoans({
          user_id: marta.userId,
          ability: "customers.see",
          until: end,
          given_by: "user_1",
        });
      await lend(new Date(Date.now() - 1000));
      await expect(api.get("/admin/customers", marta)).rejects.toMatchObject(refused("Ask"));
      await lend(new Date(Date.now() + 60_000));
      await api.get("/admin/customers", marta);
    });

    it("gives a key only its own Abilities", async () => {
      const key = await getContainer()
        .resolve(Modules.API_KEY)
        .createApiKeys({ title: "Weekly report", type: "secret", created_by: "user_1" });
      const program = { auth: { username: key.token, password: "" } };
      await expect(api.get("/admin/orders", program)).rejects.toMatchObject(
        refused("“See Orders”"),
      );

      await access().createAccessPrograms({
        api_key_id: key.id,
        abilities: ["orders.see"],
        until: new Date(Date.now() + 60_000),
        given_by: "user_1",
      });
      await api.get("/admin/orders", program);
      await expect(api.get("/admin/products", program)).rejects.toMatchObject(refused("Products"));
    });

    it("keeps who did what, and which Abilities a group uses", async () => {
      await api.post("/admin/checkout/pause", { pause: { until: null } }, nuria);
      await api.get("/admin/orders", marta);
      const uses = () => access().listAccessUses({ who_id: marta.userId });
      await until(async () => (await uses()).length > 0);

      const [event] = await access().listAccessEvents({ who_id: nuria.userId });
      expect(event).toMatchObject({
        who_kind: "operator",
        ability: "checkout.pause",
        method: "POST",
        path: "/admin/checkout/pause",
      });
      expect(await access().listAccessEvents({ who_id: marta.userId })).toEqual([]);
      expect(await uses()).toMatchObject([{ ability: "orders.see" }]);
    });

    it("says what an Operator can do", async () => {
      const { data } = await api.get("/admin/access/me", marta);
      expect(data).toMatchObject({ groups: ["Tienda"], is_owner: false });
      expect(data.abilities).toContain("orders.prepare");
      expect(data.abilities).not.toContain("orders.refund");
      expect((await api.get("/admin/access/me", owner)).data).toMatchObject({ is_owner: true });
    });
  },
});

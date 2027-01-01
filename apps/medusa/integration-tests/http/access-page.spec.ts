import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { createProductsWorkflow } from "@medusajs/medusa/core-flows";
import type { AccessResponse, Event } from "~/access/types";
import { ACCESS_MODULE } from "~/modules/access";
import { onlyCreated } from "~/territory/created";
import { signInAsOperator } from "../utils/operator";
import { openBrowser, startPocketId } from "../utils/pocket-id";
import { signInFrom } from "../utils/team";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let pocketId: Awaited<ReturnType<typeof startPocketId>>;
    let owner: Awaited<ReturnType<typeof signInAsOperator>>;
    let marta: Awaited<ReturnType<typeof signInFrom>>;

    beforeAll(async () => {
      pocketId = await startPocketId();
    });
    afterAll(() => pocketId?.close());
    beforeEach(async () => {
      marta = await signInFrom(getContainer(), api, "Tienda");
      owner = await signInAsOperator(getContainer(), api, {
        email: "owner@example.com",
        password: "supersecret",
      });
    });

    const access = () => getContainer().resolve(ACCESS_MODULE);
    const read = async (): Promise<AccessResponse> => (await api.get("/admin/access", owner)).data;
    const groupIn = ({ groups }: AccessResponse, name: string) =>
      groups.find((group) => group.name === name);
    const save = async (
      groups: Readonly<Record<string, ReadonlyArray<string>>>,
      version = 0,
    ): Promise<AccessResponse> =>
      (await api.post("/admin/access", { version, groups }, owner)).data;
    const refused = (words: string, status = 400) => ({
      response: { status, data: { message: expect.stringContaining(words) } },
    });
    const newest = async (about = "everything"): Promise<ReadonlyArray<Event>> =>
      (await api.get(`/admin/access/activity?about=${about}`, owner)).data.events;

    /** Somebody with their own passkey, in a group that can change the access and little more. */
    const nuria = async () => {
      const person = await signInFrom(getContainer(), api, "Oficina");
      await save({ Tienda: ["orders.prepare"], Oficina: ["settings.access", "products.see"] });
      const browser = openBrowser(api.defaults.baseURL, pocketId);
      await browser.signIn(person.subject);
      return { ...person, browser };
    };

    it("shows the groups, the people and what each group can do", async () => {
      const page = await read();
      expect(page.version).toBe(0);
      expect(page.groups.map(({ name }) => name)).toEqual(["Tienda", "Gestión", "Administradores"]);
      expect(groupIn(page, "Tienda")).toMatchObject({
        people: [marta.userId],
        is_owners: false,
        unused: [],
      });
      expect(page.people.find(({ id }) => id === marta.userId)).toMatchObject({
        from: "pocket-id",
        is_active: true,
      });
    });

    describe("a save", () => {
      it("is true at the next request", async () => {
        const page = await save({ Tienda: ["customers.see"] });
        expect(page.version).toBe(1);
        expect(groupIn(page, "Tienda")?.abilities).toEqual(["customers.see"]);
        await api.get("/admin/customers", marta);
        await expect(api.get("/admin/orders", marta)).rejects.toMatchObject(
          refused("Orders”", 403),
        );
      });

      it("adds what an Ability needs", async () => {
        const page = await save({ Tienda: ["orders.refund"] });
        expect(groupIn(page, "Tienda")?.abilities).toEqual([
          "orders.see",
          "orders.change",
          "orders.refund",
        ]);
      });

      it("does not win over the save of somebody else", async () => {
        await save({ Tienda: ["orders.see"] });
        await expect(save({ Tienda: ["products.see"] })).rejects.toMatchObject(
          refused("Somebody else changed the access"),
        );
        const both = await Promise.allSettled([
          save({ Tienda: ["products.see"] }, 1),
          save({ Tienda: ["customers.see"] }, 1),
        ]);
        expect(both.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
      });

      it("never takes something from the owners", async () => {
        const page = await save({ Tienda: [], Administradores: [] });
        expect(groupIn(page, "Administradores")?.abilities).toContain("settings.access");
      });

      it("can go back, and forward again", async () => {
        const before = groupIn(await read(), "Tienda")?.abilities;
        await save({ Tienda: ["customers.see"] });
        const undo = async (version: number): Promise<AccessResponse> =>
          (await api.post("/admin/access/undo", { version }, owner)).data;
        expect(groupIn(await undo(1), "Tienda")?.abilities).toEqual(before);
        expect(groupIn(await undo(2), "Tienda")?.abilities).toEqual(["customers.see"]);
      });
    });

    describe("somebody who can change the access, and not everything", () => {
      it("needs the passkey, and gives only what they have", async () => {
        const { browser, subject } = await nuria();
        const give = (ability: string) =>
          api.post(
            "/admin/access",
            { version: 1, groups: { Oficina: ["settings.access"], Tienda: [ability] } },
            browser.headers(),
          );
        await expect(give("products.see")).rejects.toMatchObject({
          response: { status: 403, data: { type: "proof_needed" } },
        });
        await browser.prove(subject);
        await expect(give("customers.see")).rejects.toMatchObject(
          refused("because you do not have it yourself"),
        );
        await give("products.see");
      });

      it("does not see more when they look as another group", async () => {
        const { browser } = await nuria();
        await save({ Oficina: ["settings.access"], Tienda: ["customers.see"] }, 1);
        await api.post("/admin/access/look", { group: "Tienda" }, browser.headers());
        await expect(api.get("/admin/customers", browser.headers())).rejects.toMatchObject(
          refused("See Customers", 403),
        );
      });
    });

    it("lets an owner look as a group, and change nothing there", async () => {
      const ivan = await signInFrom(getContainer(), api, "Administradores");
      const browser = openBrowser(api.defaults.baseURL, pocketId);
      await browser.signIn(ivan.subject);
      await api.post("/admin/access/look", { group: "Tienda" }, browser.headers());
      const { data: me } = await api.get("/admin/access/me", browser.headers());
      expect(me).toMatchObject({ look: "Tienda", groups: ["Tienda"], is_owner: false });
      await api.get("/admin/orders", browser.headers());
      await expect(api.get("/admin/customers", browser.headers())).rejects.toMatchObject(
        refused("See Customers", 403),
      );
      await expect(
        api.post("/admin/checkout/pause", { pause: null }, browser.headers()),
      ).rejects.toMatchObject({ response: { status: 403, data: { type: "only_looking" } } });

      await api.post("/admin/access/look", { group: null }, browser.headers());
      await api.get("/admin/customers", browser.headers());
      await expect(
        api.post("/admin/access/look", { group: "Tienda" }, marta),
      ).rejects.toMatchObject(refused("People, groups and keys", 403));
    });

    describe("a Loan", () => {
      const lend = (ability: string, end = tomorrow()) =>
        api.post("/admin/access/loans", { user_id: marta.userId, ability, until: end }, owner);

      it("opens an Ability, and ends when somebody says so", async () => {
        const { data } = await lend("customers.see");
        expect(data.loans).toMatchObject([{ user_id: marta.userId, ability: "customers.see" }]);
        await api.get("/admin/customers", marta);
        const { data: after } = await api.delete(`/admin/access/loans/${data.loans[0]?.id}`, owner);
        expect(after.loans).toEqual([]);
        await expect(api.get("/admin/customers", marta)).rejects.toMatchObject(refused("", 403));
      });

      it("has one end for each Ability", async () => {
        await lend("customers.see");
        expect((await lend("customers.see")).data.loans).toHaveLength(1);
      });

      it("never gives the access itself, a past end, or a year", async () => {
        await expect(lend("settings.access")).rejects.toMatchObject(refused("a group only"));
        await expect(lend("orders.see", new Date(0).toISOString())).rejects.toMatchObject(
          refused("This moment is over"),
        );
        await expect(lend("orders.see", "2099-01-01T00:00:00Z")).rejects.toMatchObject(
          refused("At most 31 days"),
        );
      });
    });

    describe("a Program", () => {
      const make = (abilities: ReadonlyArray<string>) =>
        api.post(
          "/admin/access/programs",
          { name: "Weekly report", abilities, until: tomorrow() },
          owner,
        );

      it("has a key that does its own work until somebody ends it", async () => {
        const { data } = await make(["orders.see"]);
        const key = { auth: { username: data.token, password: "" } };
        await api.get("/admin/orders", key);
        expect(data.access.programs).toMatchObject([
          { id: data.id, name: "Weekly report", abilities: ["orders.see"] },
        ]);
        expect(JSON.stringify(await read())).not.toContain(data.token);

        const body = { abilities: ["products.see"], until: tomorrow() };
        await api.post(`/admin/access/programs/${data.id}`, body, owner);
        await api.get("/admin/products", key);
        await expect(api.get("/admin/orders", key)).rejects.toMatchObject(refused("", 403));

        await api.delete(`/admin/access/programs/${data.id}`, owner);
        await expect(api.get("/admin/products", key)).rejects.toMatchObject({
          response: { status: 401 },
        });
        expect((await read()).programs).toEqual([]);
      });

      it("cannot change the access, and leaves no key when it is refused", async () => {
        await expect(make(["settings.access"])).rejects.toMatchObject(refused("a group only"));
        await expect(make([])).rejects.toMatchObject(refused("Choose what it can do"));
        expect((await read()).programs).toEqual([]);
      });

      it("gets its key only here", async () => {
        await expect(
          api.post("/admin/api-keys", { title: "Report", type: "secret" }, owner),
        ).rejects.toMatchObject(refused("Make it on the Access page"));
        await api.post("/admin/api-keys", { title: "Web", type: "publishable" }, owner);
      });
    });

    describe("the Activity", () => {
      it("says who changed what, and what can go back", async () => {
        await save({ Tienda: ["customers.see"], Gestión: [] });
        await until(async () => (await newest("access")).length === 1);
        await api.post("/admin/access/undo", { version: 1 }, owner);
        await until(async () => (await newest("access")).length === 2);
        const [undone, saved] = await newest("access");
        expect(saved).toMatchObject({
          ability: "settings.access",
          can_undo: false,
          detail: {
            what: "policy",
            version: 1,
            changes: expect.arrayContaining([
              expect.objectContaining({ group: "Tienda", gives: ["customers.see"] }),
            ]),
          },
        });
        expect(undone).toMatchObject({ can_undo: true, detail: { what: "undone", version: 2 } });
      });

      it("names the Product, and has a place for money", async () => {
        const { result } = await createProductsWorkflow(getContainer()).run({
          input: {
            products: [{ title: "Jabón", options: [{ title: "Peso", values: ["100 g"] }] }],
          },
        });
        const { id } = onlyCreated(result, "Product");
        await api.post(`/admin/products/${id}`, { subtitle: "Suave" }, owner);
        await until(async () => (await newest()).length === 1);
        expect(await newest()).toMatchObject([
          {
            ability: "products.write",
            subject: { label: "Jabón", to: `/products/${id}` },
            who: { kind: "operator" },
          },
        ]);
        expect(await newest("money")).toEqual([]);
      });

      it("does not keep what somebody only looked at", async () => {
        await read();
        expect(await access().listAccessEvents()).toEqual([]);
      });
    });
  },
});

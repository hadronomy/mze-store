import { randomUUID } from "node:crypto";
import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { passwordSignIn } from "~/access/password";
import { ACCESS_MODULE } from "~/modules/access";
import { signInAsOperator } from "../utils/operator";
import { startPocketId } from "../utils/pocket-id";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

const TOKEN = process.env["POCKET_ID_SCIM_TOKEN"] ?? "";

type Headers = Readonly<Record<string, string>>;

interface SentGroup {
  readonly externalId: string;
  readonly displayName: string;
  readonly members: ReadonlyArray<{ readonly value: string }> | null;
}

/** As Pocket ID sends it. */
const person = (given: string) => ({
  schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
  externalId: randomUUID(),
  userName: given.toLowerCase(),
  name: { givenName: given, familyName: "Pérez" },
  displayName: `${given} Pérez`,
  active: true,
  emails: [{ value: `${given.toLowerCase()}@example.com`, primary: true }],
});

type Sent = ReturnType<typeof person> | SentGroup;

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let pocketId: Awaited<ReturnType<typeof startPocketId>>;
    beforeAll(async () => {
      pocketId = await startPocketId();
    });
    afterAll(() => pocketId?.close());

    const access = () => getContainer().resolve(ACCESS_MODULE);

    const scim = (method: string, path: string, body?: Sent, headers: Headers = {}) =>
      api.request({
        method,
        url: `/scim/v2${path}`,
        ...(body && { data: JSON.stringify(body) }),
        headers: {
          authorization: `Bearer ${TOKEN}`,
          "content-type": "application/scim+json",
          ...headers,
        },
      });

    /** The browser of one person: it keeps its cookie, and goes to Pocket ID and back. */
    const browser = () => {
      let cookie = "";
      const headers = () => ({ headers: { cookie } });
      return {
        headers,
        signIn: async (subject: string) => {
          const { data: asked } = await api.post("/auth/user/pocket-id", {
            callback_url: "https://elsewhere.example.com",
          });
          const back = pocketId.use(asked.location, subject);
          const { data: came } = await api.get(`/auth/user/pocket-id/callback${back.search}`);
          const session = await api.post("/auth/session", undefined, {
            headers: { authorization: `Bearer ${came.token}` },
          });
          cookie = String(session.headers["set-cookie"]).split(";")[0] ?? "";
        },
        prove: async (subject: string, provedAt?: number) => {
          const { headers: sent } = await api.get("/admin/access/proof", {
            ...headers(),
            maxRedirects: 0,
            validateStatus: (status: number) => status === 302,
          });
          const back = pocketId.use(sent["location"], subject, provedAt);
          return api.get(`${back.pathname}${back.search}`, headers());
        },
      };
    };

    const events = async () =>
      (await access().listAccessEvents({ who_kind: "pocket-id" }, { order: { at: "ASC" } })).map(
        ({ detail }) => detail,
      );

    const team = async () => {
      const marta = person("Marta");
      const { data: made } = await scim("POST", "/Users", marta);
      const { data: group } = await scim("POST", "/Groups", {
        externalId: randomUUID(),
        displayName: "Tienda",
        members: [{ value: made.id }],
      });
      return { marta, id: String(made.id), group };
    };

    describe("SCIM", () => {
      it("opens only for Pocket ID, and only from inside", async () => {
        const closed = { response: { status: 401 } };
        await expect(
          scim("GET", "/Users", undefined, { authorization: "Bearer wrong" }),
        ).rejects.toMatchObject(closed);
        await expect(
          scim("GET", "/Users", undefined, { "x-forwarded-for": "203.0.113.7" }),
        ).rejects.toMatchObject(closed);
        await scim("GET", "/Users");
      });

      it("gives back what Pocket ID sent, so that it finds no difference", async () => {
        const { marta, id, group } = await team();
        const { data: people } = await scim("GET", "/Users?startIndex=1&count=1000");
        expect(people).toMatchObject({ totalResults: 1, Resources: [{ ...marta, id }] });
        const { data: groups } = await scim("GET", "/Groups?startIndex=1&count=1000");
        expect(groups).toMatchObject({
          totalResults: 1,
          Resources: [{ id: group.id, displayName: "Tienda", members: [{ value: id }] }],
        });
        expect(await events()).toEqual([
          { what: "joined", person: "Marta Pérez" },
          { what: "group", group: "Tienda", added: ["Marta Pérez"], removed: [] },
        ]);
      });

      it("makes one Operator when Pocket ID sends the same person twice", async () => {
        const marta = person("Marta");
        const [one, two] = await Promise.all([
          scim("POST", "/Users", marta),
          scim("POST", "/Users", marta),
        ]);
        expect(one.data.id).toBe(two.data.id);
        expect(await getContainer().resolve(Modules.USER).listUsers()).toHaveLength(1);
      });

      it("keeps the User when the name and the email change", async () => {
        const { marta, id } = await team();
        const before = await access().retrieveAccessOperator(id);
        await scim("PUT", `/Users/${id}`, {
          ...marta,
          name: { givenName: "Marta", familyName: "Santana" },
          emails: [{ value: "marta.santana@example.com", primary: true }],
        });
        const user = await getContainer().resolve(Modules.USER).retrieveUser(before.user_id);
        expect(user).toMatchObject({
          last_name: "Santana",
          email: "marta.santana@example.com",
        });
        expect((await events()).at(-1)).toEqual({
          what: "renamed",
          person: "Marta Santana",
          before: "Marta Pérez",
        });
      });

      it("refuses a second person with the same email", async () => {
        await team();
        await expect(scim("POST", "/Users", person("Marta"))).rejects.toMatchObject({
          response: { status: 409 },
        });
      });

      it("answers 404 for what it does not have, so that Pocket ID makes it again", async () => {
        const unknown = { response: { status: 404 } };
        await expect(scim("PUT", "/Users/nobody", person("Ana"))).rejects.toMatchObject(unknown);
        await expect(scim("DELETE", "/Users/nobody")).rejects.toMatchObject(unknown);
        await expect(
          scim("PUT", "/Groups/none", { externalId: "x", displayName: "X", members: null }),
        ).rejects.toMatchObject(unknown);
      });
    });

    describe("the sign-in", () => {
      it("lets a person in with what their group can do", async () => {
        const { marta, id } = await team();
        const visit = browser();
        await visit.signIn(marta.externalId);
        await api.get("/admin/products", visit.headers());
        await expect(api.get("/admin/customers", visit.headers())).rejects.toMatchObject({
          response: { status: 403 },
        });
        await until(async () => (await access().retrieveAccessOperator(id)).seen_at !== null);
      });

      it("keeps a stranger outside, and makes no User", async () => {
        await expect(browser().signIn(randomUUID())).rejects.toMatchObject({
          response: { status: 401 },
        });
        expect(await getContainer().resolve(Modules.USER).listUsers()).toHaveLength(0);
      });

      it("accepts the answer of Pocket ID one time", async () => {
        const { marta } = await team();
        const { data: asked } = await api.post("/auth/user/pocket-id");
        const back = pocketId.use(asked.location, marta.externalId);
        await api.get(`/auth/user/pocket-id/callback${back.search}`);
        await expect(api.get(`/auth/user/pocket-id/callback${back.search}`)).rejects.toMatchObject({
          response: { status: 401 },
        });
      });

      it("has one button on the login page, and it is ours", async () => {
        const { data } = await api.get("/auth/user/providers");
        expect(data.providers).toMatchObject([
          { id: "pocket-id", display_name: "Pocket ID", flow: "widget" },
          { id: "emailpass", flow: "credentials" },
        ]);
      });

      it("sends the browser from Pocket ID to the login page", async () => {
        const { headers } = await api.get("/pocket-id/sign-in?code=a&state=b", {
          maxRedirects: 0,
          validateStatus: (status: number) => status === 302,
        });
        expect(headers["location"]).toBe("/app/login?code=a&state=b&auth_provider=pocket-id");
      });
    });

    describe("a person who leaves", () => {
      const closed = {
        response: { status: 403, data: { message: expect.stringContaining("Your access") } },
      };

      it("is out at once, also in a browser that is open", async () => {
        const { marta, id } = await team();
        const visit = browser();
        await visit.signIn(marta.externalId);
        await scim("PUT", `/Users/${id}`, { ...marta, active: false });
        await expect(api.get("/admin/products", visit.headers())).rejects.toMatchObject(closed);
        await expect(browser().signIn(marta.externalId)).rejects.toMatchObject({
          response: { status: 401 },
        });
        await scim("PUT", `/Users/${id}`, marta);
        await api.get("/admin/products", visit.headers());
      });

      it("does not become a local Operator, and returns with an empty hand", async () => {
        const { marta, id } = await team();
        const visit = browser();
        await visit.signIn(marta.externalId);
        const { user_id } = await access().retrieveAccessOperator(id);
        await access().createAccessLoans({
          user_id,
          ability: "customers.see",
          until: new Date(Date.now() + 3_600_000),
          given_by: "somebody",
        });
        await scim("DELETE", `/Users/${id}`);
        await expect(api.get("/admin/products", visit.headers())).rejects.toMatchObject(closed);
        expect((await scim("GET", "/Users")).data.totalResults).toBe(0);

        const { data: again } = await scim("POST", "/Users", marta);
        expect(again.id).toBe(id);
        await api.get("/admin/users/me", visit.headers());
        await expect(api.get("/admin/products", visit.headers())).rejects.toMatchObject({
          response: { status: 403 },
        });
        await expect(api.get("/admin/customers", visit.headers())).rejects.toMatchObject({
          response: { status: 403 },
        });
        expect((await events()).map((event) => event?.["what"])).toEqual([
          "joined",
          "group",
          "left",
          "returned",
        ]);
      });

      it("leaves in Pocket ID, and not by hand", async () => {
        const { id } = await team();
        const owner = await signInAsOperator(getContainer(), api, {
          email: "owner@example.com",
          password: "supersecret",
        });
        const { user_id } = await access().retrieveAccessOperator(id);
        await expect(api.delete(`/admin/users/${user_id}`, owner)).rejects.toMatchObject({
          response: {
            status: 400,
            data: { message: expect.stringContaining("Remove the person in Pocket ID") },
          },
        });
      });
    });

    it("closes the sessions of a password when the switch is off", async () => {
      const owner = await signInAsOperator(getContainer(), api, {
        email: "owner@example.com",
        password: "supersecret",
      });
      await api.get("/admin/products", owner);
      const off = jest.replaceProperty(passwordSignIn, "isOpen", false);
      await expect(api.get("/admin/products", owner)).rejects.toMatchObject({
        response: { status: 403 },
      });
      await expect(
        api.post("/admin/invites", { email: "ana@example.com" }, owner),
      ).rejects.toMatchObject({ response: { status: 403 } });
      off.restore();
      await api.get("/admin/products", owner);
    });

    describe("the passkey again", () => {
      const ask = { headers: { accept: "application/json" } };
      const anExport = async (visit: ReturnType<typeof browser>) =>
        api.post(
          "/admin/orders/export",
          {},
          { headers: { ...ask.headers, ...visit.headers().headers } },
        );

      const inGestion = async () => {
        const { marta, id } = await team();
        await scim("POST", "/Groups", {
          externalId: randomUUID(),
          displayName: "Gestión",
          members: [{ value: id }],
        });
        const visit = browser();
        await visit.signIn(marta.externalId);
        return { marta, visit };
      };

      it("opens what needs a proof, for this person in this browser", async () => {
        const { marta, visit } = await inGestion();
        await expect(anExport(visit)).rejects.toMatchObject({
          response: { status: 403, data: { type: "proof_needed" } },
        });
        const { data: page } = await visit.prove(marta.externalId);
        expect(page).toContain("mze-access");
        await anExport(visit);

        const other = browser();
        await other.signIn(marta.externalId);
        await expect(anExport(other)).rejects.toMatchObject({ response: { status: 403 } });
      });

      it("refuses the passkey of somebody else, and an old one", async () => {
        const { marta, visit } = await inGestion();
        const refused = { response: { status: 403, data: expect.stringContaining("passkey") } };
        await expect(visit.prove(randomUUID())).rejects.toMatchObject(refused);
        await expect(visit.prove(marta.externalId, Date.now() - 3_600_000)).rejects.toMatchObject(
          refused,
        );
        await expect(anExport(visit)).rejects.toMatchObject({ response: { status: 403 } });
      });
    });
  },
});

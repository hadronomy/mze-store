import Medusa from "@medusajs/js-sdk";
import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import type { KnownAccount } from "~/api/admin/customers/[id]/account/types";
import finishMoves from "~/jobs/finish-moves";
import { startAccounts } from "../utils/accounts";
import { openShop } from "../utils/open-shop";
import { signInAsOperator } from "../utils/operator";
import { signInFrom } from "../utils/team";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

const ANA = { sub: "account-of-ana", email: "ana@example.com" };
const PHONE = "session-of-the-phone";

const account = {
  email: ANA.email,
  since: "2027-01-02T10:00:00.000Z",
  ways: [{ id: "way-google", kind: "provider", name: "google", since: "2027-01-02T10:00:00.000Z" }],
  devices: [
    {
      id: PHONE,
      browser: "Safari",
      system: "iOS",
      is_phone: true,
      used_at: "2027-01-02T10:00:00.000Z",
    },
  ],
  move: null,
} satisfies KnownAccount;

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let accounts: Awaited<ReturnType<typeof startAccounts>>;
    let shop: Awaited<ReturnType<typeof openShop>>;
    let marta: Awaited<ReturnType<typeof signInFrom>>;
    let nuria: Awaited<ReturnType<typeof signInFrom>>;
    let owner: Awaited<ReturnType<typeof signInAsOperator>>;
    let customerId: string;

    beforeAll(async () => {
      accounts = await startAccounts();
    });
    beforeEach(async () => {
      shop = await openShop(getContainer(), api.defaults.baseURL ?? "");
      marta = await signInFrom(getContainer(), api, "Tienda");
      nuria = await signInFrom(getContainer(), api, "Gestión");
      owner = await signInAsOperator(getContainer(), api, {
        email: "owner@example.com",
        password: "supersecret",
      });
      await new Medusa({
        baseUrl: api.defaults.baseURL ?? "",
        publishableKey: shop.publishableKey,
      }).client.fetch("/store/auth/session", {
        method: "POST",
        body: { proof: accounts.prove(ANA) },
      });
      customerId = (await customerWith(ANA.email))?.id ?? "";
      accounts.asked.length = 0;
      accounts.say(200, JSON.stringify(account));
    });
    afterEach(() => shop.close());
    afterAll(() => accounts?.close());

    const customerWith = async (email: string) => {
      const [customer] = await getContainer()
        .resolve(Modules.CUSTOMER)
        .listCustomers({ email, has_account: true });
      return customer;
    };
    const path = (rest = "") => `/admin/customers/${customerId}/account${rest}`;
    const refused = (status: number, words: string) => ({
      response: { status, data: { message: expect.stringContaining(words) } },
    });

    it("shows how a person enters, to an Operator who sees Customers", async () => {
      expect((await api.get(path(), nuria)).data).toEqual({ state: "known", account });
      expect(accounts.asked).toEqual([{ path: "accounts/account-of-ana", body: "" }]);
      await expect(api.get(path(), marta)).rejects.toMatchObject(
        refused(403, "See Customers and their Orders"),
      );
    });

    it("opens the page of a guest, and the one of a Customer whose Account nobody can read", async () => {
      const guest = await getContainer()
        .resolve(Modules.CUSTOMER)
        .createCustomers({ email: "luis@example.com" });
      const ofGuest = await api.get(`/admin/customers/${guest.id}/account`, nuria);
      expect(ofGuest.data).toEqual({ state: "none" });
      expect(accounts.asked).toEqual([]);

      for (const nonsense of ["{}", "<h1>Bad gateway</h1>"]) {
        accounts.say(502, nonsense);
        expect((await api.get(path(), nuria)).data).toEqual({ state: "silent" });
      }
      await expect(api.delete(path("/devices"), nuria)).rejects.toMatchObject(
        refused(500, "does not answer"),
      );
    });

    it("closes one device or all, and takes a way in away", async () => {
      const response = await api.delete(path(`/devices/${PHONE}`), nuria);
      expect(response.data).toEqual({ state: "known", account });
      await api.delete(path("/devices"), nuria);
      await api.delete(path("/ways/way-google"), nuria);

      expect(accounts.asked).toEqual([
        { path: "accounts/account-of-ana/close", body: JSON.stringify({ device: PHONE }) },
        { path: "accounts/account-of-ana/close", body: "{}" },
        { path: "accounts/account-of-ana/remove", body: JSON.stringify({ way: "way-google" }) },
      ]);
      await expect(api.delete(path("/devices"), marta)).rejects.toMatchObject(
        refused(403, "Close devices, remove ways in"),
      );
    });

    it("moves an Account only with a new proof of the Operator, and keeps how they knew", async () => {
      const move = { email: " Ana.Perez@Example.com", known_by: "face" };
      await expect(api.post(path("/move"), move, nuria)).rejects.toMatchObject(
        refused(403, "Use your passkey again"),
      );
      await expect(api.post(path("/move"), { email: move.email }, owner)).rejects.toMatchObject({
        response: { status: 400 },
      });
      expect(accounts.asked).toEqual([]);

      await api.post(path("/move"), move, owner);
      await api.delete(path("/move"), nuria);
      expect(accounts.asked).toEqual([
        {
          path: "accounts/account-of-ana/move",
          body: JSON.stringify({ email: "ana.perez@example.com" }),
        },
        { path: "accounts/account-of-ana/move/cancel", body: "{}" },
      ]);
      const activity = async () =>
        JSON.stringify((await api.get("/admin/access/activity", owner)).data);
      await until(async () => (await activity()).includes('"known_by":"face"'));
      // The log stays for a long time, so it holds no email of a Shopper.
      expect(await activity()).not.toContain("ana.perez");
    });

    it("says why the Account service refuses a move", async () => {
      accounts.say(409, JSON.stringify({ code: "EMAIL_TAKEN" }));
      await expect(
        api.post(path("/move"), { email: "luis@example.com", known_by: "order" }, owner),
      ).rejects.toMatchObject(refused(422, "Another Account already has this email."));
    });

    it("gives the Customer the new email when a move ends", async () => {
      accounts.say(
        200,
        JSON.stringify({ accounts: [{ id: ANA.sub, email: "ana.perez@example.com" }] }),
      );
      await finishMoves(getContainer());
      expect(await customerWith("ana.perez@example.com")).toMatchObject({ id: customerId });

      accounts.say(502, "{}");
      await finishMoves(getContainer());
    });

    it("leaves the email of an Account to the Account", async () => {
      const save = (body: Readonly<Record<string, string>>) =>
        api.post(`/admin/customers/${customerId}`, body, nuria);
      await expect(save({ email: "other@example.com" })).rejects.toMatchObject(
        refused(400, "This email belongs to the Account"),
      );
      await save({ first_name: "Ana", email: ANA.email });
      expect(await customerWith(ANA.email)).toMatchObject({ first_name: "Ana" });
    });
  },
});

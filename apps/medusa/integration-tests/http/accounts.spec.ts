import Medusa from "@medusajs/js-sdk";
import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import type { StoreAuthSessionResponse } from "~/api/store/auth/session/route";
import { startAccounts } from "../utils/accounts";
import { openShop } from "../utils/open-shop";
import { IN_TENERIFE } from "../utils/shopper";

jest.setTimeout(120 * 1000);

const HOME = "Envío a domicilio";
const ANA = { sub: "account-of-ana", email: "ana@example.com" };
const LUIS = { sub: "account-of-luis", email: "luis@example.com" };

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let accounts: Awaited<ReturnType<typeof startAccounts>>;
    let shop: Awaited<ReturnType<typeof openShop>>;

    beforeAll(async () => {
      accounts = await startAccounts();
    });
    beforeEach(async () => {
      shop = await openShop(getContainer(), api.defaults.baseURL ?? "");
    });
    afterEach(() => shop.close());
    afterAll(() => accounts?.close());

    const exchange = (proof: string) =>
      new Medusa({
        baseUrl: api.defaults.baseURL ?? "",
        publishableKey: shop.publishableKey,
      }).client.fetch<StoreAuthSessionResponse>("/store/auth/session", {
        method: "POST",
        body: { proof },
      });

    /** What the Storefront server does for a person who is in. */
    const enter = async (claims: typeof ANA) => {
      const { token, claimed_orders: claimed } = await exchange(accounts.prove(claims));
      const { store, client } = new Medusa({
        baseUrl: api.defaults.baseURL ?? "",
        publishableKey: shop.publishableKey,
        auth: { type: "jwt", jwtTokenStorageMethod: "memory" },
      });
      await client.setToken(token);

      return {
        claimed,
        customer: async () => (await store.customer.retrieve()).customer,
        orders: async () => (await store.order.list()).orders.map(({ id }) => id),
      };
    };

    const buyAsGuest = async (email: string) =>
      (await (await shop.startBuying(email, IN_TENERIFE, HOME)).pay()).id;

    it("gives a new Account its own Customer, and the same one each time", async () => {
      const first = await (await enter(ANA)).customer();
      const second = await (await enter(ANA)).customer();

      expect(first).toMatchObject({ email: "ana@example.com", has_account: true });
      expect(second.id).toBe(first.id);
    });

    it("brings the Guest Orders of the mailbox, also those after the first time", async () => {
      const before = await buyAsGuest("ana@example.com");
      const other = await buyAsGuest("luis@example.com");
      const ana = await enter(ANA);
      expect(ana.claimed).toBe(1);
      expect(await ana.orders()).toEqual([before]);

      const after = await buyAsGuest("ana@example.com");
      const again = await enter(ANA);
      expect(again.claimed).toBe(1);
      expect((await again.orders()).toSorted()).toEqual([before, after].toSorted());

      expect((await enter(ANA)).claimed).toBe(0);
      expect(await (await enter(LUIS)).orders()).toEqual([other]);
    });

    it("follows the Account to a new email, and brings the Guest Orders of that one too", async () => {
      const old = await buyAsGuest("ana@example.com");
      const { id } = await (await enter(ANA)).customer();
      const later = await buyAsGuest("ana.perez@example.com");

      const moved = await enter({ ...ANA, email: "ana.perez@example.com" });
      expect(await moved.customer()).toMatchObject({ id, email: "ana.perez@example.com" });
      expect((await moved.orders()).toSorted()).toEqual([old, later].toSorted());
    });

    it("gives a free email to the next person, and keeps the Orders of the one before", async () => {
      const order = await buyAsGuest("ana@example.com");
      await enter(ANA);
      // Ana moved to another email and did not come back. Luis has the old one now.
      const luis = await enter({ ...LUIS, email: "ana@example.com" });

      expect(await luis.customer()).toMatchObject({ email: "ana@example.com" });
      expect(await luis.orders()).toEqual([]);
      const ana = await enter({ ...ANA, email: "ana.perez@example.com" });
      expect(await ana.orders()).toEqual([order]);
    });

    it("makes one Customer when two pages ask at the same time", async () => {
      const both = await Promise.all([enter(ANA), enter(ANA)]);
      const [one, two] = await Promise.all(both.map(({ customer }) => customer()));

      expect(one?.id).toBe(two?.id);
      const customers = await getContainer()
        .resolve(Modules.CUSTOMER)
        .listCustomers({ email: ANA.email, has_account: true });
      expect(customers).toHaveLength(1);
    });

    it("refuses each proof that is not good", async () => {
      const now = Math.floor(Date.now() / 1000);
      const refused = { status: 401 };

      for (const proof of [
        "not a proof",
        accounts.forge(ANA),
        accounts.prove({ ...ANA, exp: now - 1 }),
        accounts.prove({ ...ANA, aud: "another-shop" }),
        accounts.prove({ ...ANA, iss: "another-service" }),
        accounts.prove({ ...ANA, email_verified: false }),
      ]) {
        await expect(exchange(proof)).rejects.toMatchObject(refused);
      }
    });

    it("has no other door for a Shopper", async () => {
      for (const path of ["/auth/customer/emailpass/register", "/auth/customer/emailpass"]) {
        await expect(
          api.post(path, { email: "ana@example.com", password: "a-long-password" }),
        ).rejects.toMatchObject({
          response: { data: { message: expect.stringContaining("not allowed") } },
        });
      }
    });
  },
});

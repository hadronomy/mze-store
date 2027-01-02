import Medusa from "@medusajs/js-sdk";
import type { HttpTypes } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import type { KnownAccount } from "~/api/admin/customers/[id]/account/types";
import forget from "~/jobs/forget";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";
import { followOrders } from "~/orders/follow";
import { onlyCreated } from "~/territory/created";
import { startAccounts } from "../utils/accounts";
import { openShop } from "../utils/open-shop";
import { signInAsOperator } from "../utils/operator";
import { columnsWith } from "../utils/search";
import { IN_TENERIFE } from "../utils/shopper";
import type { Address } from "../utils/shopper";

jest.setTimeout(120 * 1000);

const HOME = "Envío a domicilio";

/** Every word is strange, so a search finds this person and nothing else. */
const XIMENA: Address = {
  ...IN_TENERIFE,
  first_name: "Ximenarda",
  last_name: "Quiñonazo",
  address_1: "Calle Zorrocotroco 99",
  city: "Villamarcador",
  phone: "+34 611 22 33 44",
};
const EMAIL = "ximenarda@marcador.example";
const OLD_EMAIL = "antigua@marcador.example";
const TAX_ID = "00000000T";
const TRACES = ["ximenarda", "quiñonazo", "zorrocotroco", "villamarcador", "marcador.example"];
const MARKS = [...TRACES, "611 22 33 44", TAX_ID, "TRACK-MARCADOR"];

/** Medusa forgets these after three days by itself, and a request waits as long. */
const SHORT_MEMORY = new Set(["workflow_execution.context", "workflow_execution.execution"]);

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let accounts: Awaited<ReturnType<typeof startAccounts>>;
    let shop: Awaited<ReturnType<typeof openShop>>;
    let operator: Awaited<ReturnType<typeof signInAsOperator>>;

    beforeAll(async () => {
      accounts = await startAccounts();
    });
    beforeEach(async () => {
      shop = await openShop(getContainer(), api.defaults.baseURL ?? "");
      operator = await signInAsOperator(getContainer(), api, {
        email: "owner@example.com",
        password: "supersecret",
      });
      accounts.asked.length = 0;
      accounts.say(
        200,
        JSON.stringify({
          email: EMAIL,
          since: "2027-01-02T10:00:00.000Z",
          ways: [],
          devices: [],
          move: null,
          erased: true,
        } satisfies KnownAccount & { erased: true }),
      );
    });
    afterEach(() => shop.close());
    afterAll(() => accounts?.close());

    const erasures = () => getContainer().resolve<ErasureModuleService>(ERASURE_MODULE);
    const sql = () => getContainer().resolve(ContainerRegistrationKeys.PG_CONNECTION);

    const placesWith = async (marks: ReadonlyArray<string>) =>
      (await columnsWith(getContainer(), marks)).filter((column) => !SHORT_MEMORY.has(column));

    const buy = (email = EMAIL) =>
      shop.buy(email, XIMENA, HOME, 1, {
        ...XIMENA,
        company: "Marcador.example SL",
        taxId: TAX_ID,
      });

    /** Ximena has an Account, and an address in it. */
    const enter = async () => {
      const { client, store } = new Medusa({
        baseUrl: api.defaults.baseURL ?? "",
        publishableKey: shop.publishableKey,
        auth: { type: "jwt", jwtTokenStorageMethod: "memory" },
      });
      const { token } = await client.fetch<{ token: string }>("/store/auth/session", {
        method: "POST",
        body: { proof: accounts.prove({ sub: "account-of-ximena", email: EMAIL }) },
      });
      await client.setToken(token);
      await store.customer.update({
        first_name: XIMENA.first_name,
        last_name: XIMENA.last_name,
        phone: XIMENA.phone,
      });
      await store.customer.createAddress(XIMENA);

      return (await store.customer.retrieve()).customer.id;
    };

    const send = async ({ id, items }: HttpTypes.StoreOrder) => {
      const lines = [{ id: onlyCreated(items ?? [], "line item").id, quantity: 1 }];
      const { data } = await api.post(
        `/admin/orders/${id}/fulfillments?fields=+fulfillments.*`,
        { items: lines },
        operator,
      );
      const parcel = `/admin/orders/${id}/fulfillments/${data.order.fulfillments.at(-1).id}`;
      const label = { tracking_number: "TRACK-MARCADOR", tracking_url: "#", label_url: "#" };
      await api.post(`${parcel}/shipments`, { items: lines, labels: [label] }, operator);

      return { arrives: () => api.post(`${parcel}/mark-as-delivered`, {}, operator) };
    };

    /** Odoo took everything that the shop told it. */
    const book = async () => {
      await followOrders(getContainer());
      await sql()("sync_record").update({ state: "accepted", request: null });
    };

    const ask = async (customerId: string, dueAt = new Date()) =>
      erasures().createErasureRequests({
        customer_id: customerId,
        asked_at: new Date(),
        due_at: dueAt,
        stop_hash: customerId,
      });
    const stateOf = async (id: string) => (await erasures().retrieveErasureRequest(id)).state;

    it("leaves nothing of a person in any column, and closes one copy for a judge", async () => {
      const order = await buy();
      const guest = await buy(OLD_EMAIL);
      await shop.emailAbout(EMAIL, "");
      const customerId = await enter();
      // The Order with the wrong email gets the right one, and Medusa remembers both.
      await api.post(`/admin/orders/${guest.id}`, { email: EMAIL }, operator);
      await (await send(order)).arrives();
      await (await send(guest)).arrives();
      await shop.emailAbout(EMAIL, "va de camino");
      await book();
      const before = await placesWith(MARKS);
      expect(before).toEqual(
        expect.arrayContaining(["customer.email", "order_address.metadata", "notification.to"]),
      );

      const { id } = await ask(customerId);
      await forget(getContainer());

      expect(await placesWith(MARKS)).toEqual([]);
      expect(accounts.asked).toContainEqual({
        path: "accounts/account-of-ximena/erase",
        body: "{}",
      });
      expect(await erasures().retrieveErasureRequest(id)).toMatchObject({
        state: "done",
        trace: null,
        receipt: { account: 1, customers: 3, orders: 2, parcels: 2 },
        ended_at: expect.any(Date),
      });
      const copy = onlyCreated(await erasures().listSealedCopies({}), "Sealed Copy");
      expect(copy).toMatchObject({ key: id, customer_ids: expect.arrayContaining([customerId]) });
      expect(copy.content).toMatch(/^-----BEGIN AGE ENCRYPTED FILE-----/);
      expect(copy.destroy_at.getUTCFullYear()).toBe(new Date().getUTCFullYear() + 5);
      // The Order is still what the shop sold.
      const { data } = await api.get(`/admin/orders/${order.id}`, operator);
      expect(data.order).toMatchObject({ total: order.total });
      expect(data.order.shipping_address).toMatchObject({ province: "es-tf", country_code: "es" });
    });

    it("leaves everybody else alone", async () => {
      await shop.buy("luis@example.com", IN_TENERIFE, HOME);
      const before = await columnsWith(getContainer(), ["luis@example.com", "Calle Ejemplo"]);
      await ask(await enter());
      await forget(getContainer());

      expect(await columnsWith(getContainer(), ["luis@example.com", "Calle Ejemplo"])).toEqual(
        before,
      );
      expect(await erasures().listSealedCopies({})).toEqual([]);
    });

    it("waits for the day, and for the Parcel", async () => {
      const order = await buy();
      const customerId = await enter();
      const early = await ask(customerId, new Date(Date.now() + 60_000));
      await forget(getContainer());
      expect(await stateOf(early.id)).toBe("waiting");

      await erasures().updateErasureRequests({ id: early.id, due_at: new Date() });
      const parcel = await send(order);
      await book();
      await forget(getContainer());
      expect(await stateOf(early.id)).toBe("waiting");

      await parcel.arrives();
      await book();
      await forget(getContainer());
      expect(await stateOf(early.id)).toBe("done");
    });

    it("goes on after a failure, and loses nothing of the copy", async () => {
      await (await send(await buy())).arrives();
      await book();
      const { id } = await ask(await enter());
      const good = { path: "accounts/account-of-ximena/erase", body: "{}" };
      accounts.say(500, "{}");
      await forget(getContainer());
      expect(await stateOf(id)).toBe("working");
      expect(await placesWith(["zorrocotroco"])).not.toEqual([]);

      accounts.say(404, JSON.stringify({ code: "NO_ACCOUNT", erased: true }));
      await forget(getContainer());
      accounts.say(200, JSON.stringify({ erased: true }));
      await forget(getContainer());

      expect(accounts.asked).toContainEqual(good);
      expect(await stateOf(id)).toBe("done");
      expect(await placesWith(MARKS)).toEqual([]);
      expect(await erasures().listSealedCopies({})).toHaveLength(1);
    });

    it("forgets the buyer of an Order after three years, and destroys the copy after five", async () => {
      const old = await buy();
      await (await send(old)).arrives();
      const young = await shop.buy("luis@example.com", IN_TENERIFE, HOME);
      await (await send(young)).arrives();
      await book();
      await forget(getContainer());
      expect(await erasures().listSealedCopies({})).toEqual([]);

      await sql()("order").where({ id: old.id }).update({ created_at: "2023-01-02" });
      await forget(getContainer());
      // The Parcel arrived today, and the three years start there.
      expect(await erasures().listSealedCopies({})).toEqual([]);

      await sql()("fulfillment").update({ delivered_at: "2023-01-05" });
      await forget(getContainer());
      expect(await placesWith([...TRACES, TAX_ID])).toEqual([]);
      expect(await columnsWith(getContainer(), ["luis@example.com"])).toContain("order.email");
      const copy = onlyCreated(await erasures().listSealedCopies({}), "Sealed Copy");
      expect(copy).toMatchObject({ key: old.id, destroy_at: new Date("2028-01-02") });

      await erasures().updateSealedCopies({ id: copy.id, destroy_at: new Date("2026-01-01") });
      await forget(getContainer());
      expect(await sql()("sealed_copy").count()).toEqual([{ count: "0" }]);
    });

    it("forgets a Cart that somebody left a month ago", async () => {
      await shop.startBuying(EMAIL, XIMENA, HOME);
      await forget(getContainer());
      expect(await placesWith(MARKS)).toContain("cart.email");

      await sql()("cart").update({ updated_at: "2026-01-01" });
      await forget(getContainer());
      expect(await placesWith(MARKS)).toEqual([]);
      expect(await erasures().listSealedCopies({})).toEqual([]);
    });
  },
});

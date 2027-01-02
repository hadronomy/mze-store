import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import type { CarrierRulesResponse, ChosenService } from "~/carriers/types";
import type { Pack } from "~/parcels/schema";
import type { CarriersResponse, OrderParcelsResponse, ParcelsResponse } from "~/parcels/types";
import { openShop } from "../utils/open-shop";
import { signInAsOperator } from "../utils/operator";
import { IN_TENERIFE } from "../utils/shopper";

jest.setTimeout(120 * 1000);

const HOME = "Envío a domicilio";
const NUMBER = "3230000082990800";

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shop: Awaited<ReturnType<typeof openShop>>;
    let operator: Awaited<ReturnType<typeof signInAsOperator>>;

    beforeAll(async () => {
      shop = await openShop(getContainer(), api.defaults.baseURL);
    });

    beforeEach(async () => {
      operator = await signInAsOperator(getContainer(), api, {
        email: "operator@mze.store",
        password: "supersecret",
      });
    });

    afterAll(() => shop?.close());

    const board = async (): Promise<ParcelsResponse> =>
      (await api.get("/admin/parcels", operator)).data;
    const ofOrder = async ({ id }: { readonly id: string }): Promise<OrderParcelsResponse> =>
      (await api.get(`/admin/orders/${id}/parcels`, operator)).data;
    const waiting = async ({ id }: { readonly id: string }) =>
      (await board()).to_pack.find((order) => order.order_id === id);
    const pack = async (
      orders: { readonly id: string } | ReadonlyArray<{ readonly id: string }>,
      label: Pack["label"] = null,
    ): Promise<ParcelsResponse> =>
      (
        await api.post(
          "/admin/parcels",
          { order_ids: [orders].flat().map(({ id }) => id), label } satisfies Pack,
          operator,
        )
      ).data;
    const unpack = (id: string | undefined) => api.delete(`/admin/parcels/${id}`, operator);
    const take = async (ids: ReadonlyArray<string>): Promise<ParcelsResponse> =>
      (await api.post("/admin/parcels/taken", { ids }, operator)).data;
    const refusal = (message: string, status = 400) => ({
      response: { status, data: { message: expect.stringContaining(message) } },
    });

    it("leads an Order from the shelf to the Shopper", async () => {
      const order = await shop.buy("whole@example.com", IN_TENERIFE, HOME, 2);

      const { to_pack: toPack } = await board();
      expect(toPack).toMatchObject([
        {
          order_id: order.id,
          order_number: order.display_id,
          is_rest: false,
          receiver: {
            name: "Carmen Pérez",
            address: ["Calle Ejemplo 12", "38001 Santa Cruz de Tenerife"],
            phone: "+34 600 00 00 00",
          },
          lines: [{ name: "Jabón de aloe vera", variant: "100 g", quantity: 2 }],
        },
      ]);

      // The scanner of a label writes spaces as they are printed.
      const packed = await pack(order, {
        carrier: "correos-express",
        number: "3230 0000 8299 0800",
      });
      const page = `https://s.correosexpress.com/c?n=${NUMBER}`;
      expect(packed).toMatchObject({
        to_pack: [],
        packed: [
          {
            orders: [{ order_id: order.id, things: 2 }],
            label: { carrier: "correos-express", number: NUMBER, page },
            taken_at: null,
          },
        ],
        on_the_way: [],
      });
      // Nobody hears of a box that is still in the shop.
      expect((await shop.inboxOf("whole@example.com")).length).toBeLessThan(2);

      const ids = packed.packed.map(({ id }) => id);
      expect(await take(ids)).toMatchObject({
        packed: [],
        on_the_way: [{ id: ids[0], label: { number: NUMBER }, taken_at: expect.any(String) }],
      });
      const { text } = await shop.emailAbout("whole@example.com", "va de camino");
      expect(text).toContain(`Seguir el envío: ${page}`);

      // A second press, of somebody else or of the same person, sends nothing again.
      await take(ids);
      expect(
        (await shop.inboxOf("whole@example.com")).filter(({ subject }) =>
          subject.includes("va de camino"),
        ),
      ).toHaveLength(1);

      await api.post("/admin/parcels/arrived", { ids }, operator);
      expect((await board()).on_the_way).toEqual([]);
      expect(await ofOrder(order)).toMatchObject({
        is_delivery: true,
        parcels: [{ id: ids[0], delivered_at: expect.any(String) }],
      });
    });

    it("proposes the service that the shop chose for the place", async () => {
      const order = await shop.buy("proposal@example.com", IN_TENERIFE, HOME, 1);
      const rules = "/admin/carriers/rules";
      const { zones }: CarrierRulesResponse = (await api.get(rules, operator)).data;
      const zone = zones.find(({ name }) => name === "Canarias");
      const choice = { carrier: "correos-express", service: "69" };
      const choose = async (next: ChosenService | null): Promise<CarrierRulesResponse> =>
        (await api.post(`${rules}/${zone?.id}`, { choice: next }, operator)).data;
      const turnOn = (...services: ReadonlyArray<string>) =>
        api.post(
          "/admin/carriers/accounts/correos-express",
          {
            fields: { user: "w001", password: "secret", customer: "12345", sender: "123456789" },
            services,
          },
          operator,
        );
      const proposal = async () => (await waiting(order))?.proposal;

      expect(zone?.choice).toBeNull();
      expect(await proposal()).toBeNull();
      // The shop has no account yet, and then it has one without this service.
      await expect(choose(choice)).rejects.toMatchObject(refusal("does not have this service"));
      await turnOn("63");
      await expect(choose(choice)).rejects.toMatchObject(refusal("does not have this service"));

      await turnOn("63", "69");
      expect((await choose(choice)).zones).toContainEqual({ ...zone, choice });
      expect(await proposal()).toEqual({
        carrier: "correos-express",
        service: "Canarias Marítimo",
        zone: "Canarias",
      });

      // The choice stays, so that the page can say what is missing.
      await turnOn("63");
      expect(await proposal()).toBeNull();
      const { data }: { data: CarrierRulesResponse } = await api.get(rules, operator);
      expect(data.zones).toContainEqual({ ...zone, choice });

      expect((await choose(null)).zones).toContainEqual({ ...zone, choice: null });
      await expect(api.post(`${rules}/nowhere`, { choice: null }, operator)).rejects.toMatchObject(
        refusal("does not deliver to this place", 404),
      );
    });

    it("packs what is left after a part, and only once", async () => {
      const order = await shop.buy("rest@example.com", IN_TENERIFE, HOME, 3);
      await api.post(
        `/admin/orders/${order.id}/fulfillments`,
        { items: [{ id: order.items?.[0]?.id, quantity: 1 }] },
        operator,
      );
      expect(await waiting(order)).toMatchObject({
        is_rest: true,
        lines: [{ quantity: 2 }],
      });

      await pack(order);
      await expect(pack(order)).rejects.toMatchObject(refusal("Nothing of this Order is left"));
      expect((await ofOrder(order)).parcels).toMatchObject([
        { orders: [{ things: 1 }], label: null },
        { orders: [{ things: 2 }], label: null },
      ]);
    });

    it("gives two hands on one Order only one Parcel", async () => {
      const order = await shop.buy("race@example.com", IN_TENERIFE, HOME, 1);
      await Promise.allSettled([pack(order), pack(order)]);
      expect((await ofOrder(order)).parcels).toHaveLength(1);
    });

    it("refuses a number of another Carrier, and the number of another box", async () => {
      const first = await shop.buy("first@example.com", IN_TENERIFE, HOME);
      const second = await shop.buy("second@example.com", IN_TENERIFE, HOME);

      await expect(pack(first, { carrier: "gls", number: "ABC" })).rejects.toMatchObject(
        refusal("GLS has no number like “ABC”."),
      );
      await pack(first, { carrier: "correos-express", number: NUMBER });
      await expect(
        pack(second, { carrier: "correos-express", number: NUMBER }),
      ).rejects.toMatchObject(refusal(`The Parcel of Order ${first.display_id} has this number`));
      // A refusal leaves the Order on the shelf.
      expect(await waiting(second)).toBeDefined();

      const {
        parcels: [parcel],
      } = await ofOrder(first);
      const change = (label: Pack["label"]) =>
        api.post(`/admin/parcels/${parcel?.id}`, { label }, operator);
      await change({ carrier: "correos-express", number: NUMBER });
      await change({
        carrier: "gls",
        number: "https://mygls.gls-spain.es/e/61771000000123/38001/es",
      });
      expect((await ofOrder(first)).parcels).toMatchObject([
        {
          label: {
            carrier: "gls",
            number: "61771000000123",
            page: "https://mygls.gls-spain.es/e/61771000000123/38001/es",
          },
        },
      ]);
    });

    it("keeps the number of a box barcode, and learns who brings the Parcels", async () => {
      const order = await shop.buy("barcode@example.com", IN_TENERIFE, HOME);
      const used = async (): Promise<CarriersResponse> =>
        (await api.get("/admin/carriers", operator)).data;
      expect(await used()).toEqual({ used: {} });

      // Box 01 of the same Parcel, for the postal code 28010.
      const { packed } = await pack(order, {
        carrier: "correos-express",
        number: "63300020012389801280107",
      });
      expect(packed).toMatchObject([{ label: { number: "6330002001238987" } }]);
      expect(await used()).toEqual({ used: { "correos-express": 1 } });
    });

    describe("with two Orders of one person", () => {
      const ON_THE_SHORE = { ...IN_TENERIFE, address_1: "Calle del Mar 7", postal_code: "38002" };
      const label = { carrier: "correos-express", number: NUMBER } as const;
      const comingTo = async (address: string) =>
        (await shop.inboxOf(address)).filter(({ subject }) => subject.includes("de camino"));

      it("sends one Parcel, with one number and one email", async () => {
        const first = await shop.buy("both@example.com", IN_TENERIFE, HOME, 2);
        const second = await shop.buy("both@example.com", ON_THE_SHORE, HOME);
        expect(await waiting(second)).toMatchObject({
          email: "both@example.com",
          is_shipping_paid: true,
        });

        // The first one gives the address.
        const { to_pack: left, packed } = await pack([second, first], label);
        expect(left).toEqual([]);
        expect(packed).toMatchObject([
          {
            orders: [
              { order_id: second.id, things: 1 },
              { order_id: first.id, things: 2 },
            ],
            receiver: { address: ["Calle del Mar 7", "38002 Santa Cruz de Tenerife"] },
            label: { number: NUMBER },
          },
        ]);
        const ids = packed.map(({ id }) => id);
        expect((await ofOrder(first)).parcels).toEqual(packed);

        const other = "9330007598430074";
        await api.post(
          `/admin/parcels/${ids[0]}`,
          { label: { ...label, number: other } },
          operator,
        );
        expect(await take(ids)).toMatchObject({
          packed: [],
          on_the_way: [{ id: ids[0], orders: [{}, {}], label: { number: other } }],
        });
        const { subject, text } = await shop.emailAbout("both@example.com", "de camino");
        expect(subject).toBe(
          `Tus pedidos ${second.display_id} y ${first.display_id} van de camino`,
        );
        expect(text).toContain("juntos en un solo paquete");
        expect(text).toContain("Calle del Mar 7");
        expect(await comingTo("both@example.com")).toHaveLength(1);
        // Each of the two Orders shows the same email.
        for (const { id } of [first, second]) {
          const { data } = await api.get(`/admin/orders/${id}/emails`, operator);
          expect(data.emails).toContainEqual(
            expect.objectContaining({ kind: "on-its-way", about: ids[0], state: "sent" }),
          );
        }

        await expect(unpack(ids[0])).rejects.toMatchObject(refusal("nobody can unpack it"));
        await api.post("/admin/parcels/arrived", { ids }, operator);
        for (const order of [first, second]) {
          expect((await ofOrder(order)).parcels).toMatchObject([
            { id: ids[0], delivered_at: expect.any(String) },
          ]);
        }
      });

      it("puts both back on the shelf", async () => {
        const first = await shop.buy("back@example.com", IN_TENERIFE, HOME);
        const second = await shop.buy("back@example.com", IN_TENERIFE, HOME);
        const {
          packed: [parcel],
        } = await pack([first, second], label);
        await unpack(parcel?.id);

        expect(await board()).toMatchObject({
          to_pack: [{ order_id: first.id }, { order_id: second.id }],
          packed: [],
        });
        // The number is free again.
        expect((await pack([first, second], label)).packed).toHaveLength(1);
      });

      it("does not join two people, nor an Order that somebody packed", async () => {
        const mine = await shop.buy("mine@example.com", IN_TENERIFE, HOME);
        const yours = await shop.buy("yours@example.com", IN_TENERIFE, HOME);
        await expect(pack([mine, yours])).rejects.toMatchObject(refusal("different people"));

        const more = await shop.buy("mine@example.com", IN_TENERIFE, HOME);
        await pack(more);
        await expect(pack([mine, more])).rejects.toMatchObject(
          refusal("Nothing of this Order is left"),
        );
        expect(await waiting(mine)).toBeDefined();
      });
    });

    it("takes a Parcel apart again, and leaves pickups and cancelled Orders out", async () => {
      const order = await shop.buy("apart@example.com", IN_TENERIFE, HOME);
      const pickup = await shop.buy("pickup@example.com", IN_TENERIFE, "Recogida en la tienda");
      const cancelled = await shop.buy("cancelled@example.com", IN_TENERIFE, HOME);
      await api.post(`/admin/orders/${cancelled.id}/cancel`, {}, operator);
      expect((await board()).to_pack.map(({ order_id: id }) => id)).toEqual([order.id]);
      expect(await ofOrder(pickup)).toEqual({ is_delivery: false, parcels: [] });

      const {
        packed: [parcel],
      } = await pack(order);
      await unpack(parcel?.id);
      expect(await board()).toMatchObject({ to_pack: [{ order_id: order.id }], packed: [] });
      await expect(
        api.post(
          `/admin/parcels/${parcel?.id}`,
          { label: { carrier: "correos-express", number: NUMBER } },
          operator,
        ),
      ).rejects.toMatchObject(refusal("unpacked"));
    });
  },
});

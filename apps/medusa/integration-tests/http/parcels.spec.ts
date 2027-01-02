import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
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
    const pack = async (
      { id }: { readonly id: string },
      label: Pack["label"] = null,
    ): Promise<ParcelsResponse> =>
      (await api.post("/admin/parcels", { order_id: id, label } satisfies Pack, operator)).data;
    const take = async (ids: ReadonlyArray<string>): Promise<ParcelsResponse> =>
      (await api.post("/admin/parcels/taken", { ids }, operator)).data;
    const refusal = (message: string, status = 400) => ({
      response: { status, data: { message: expect.stringContaining(message) } },
    });

    it("leads an Order from the shelf to the Shopper", async () => {
      const order = await shop.buy("whole@example.com", IN_TENERIFE, HOME, 2);

      const { to_pack: waiting } = await board();
      expect(waiting).toMatchObject([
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
            order_id: order.id,
            things: 2,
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

      await api.post(`/admin/handovers/${ids[0]}`, {}, operator);
      expect((await board()).on_the_way).toEqual([]);
      expect(await ofOrder(order)).toMatchObject({
        is_delivery: true,
        to_pack: null,
        parcels: [{ id: ids[0], delivered_at: expect.any(String) }],
      });
    });

    it("packs what is left after a part, and only once", async () => {
      const order = await shop.buy("rest@example.com", IN_TENERIFE, HOME, 3);
      await api.post(
        `/admin/orders/${order.id}/fulfillments`,
        { items: [{ id: order.items?.[0]?.id, quantity: 1 }] },
        operator,
      );
      expect((await ofOrder(order)).to_pack).toMatchObject({
        is_rest: true,
        lines: [{ quantity: 2 }],
      });

      await pack(order);
      await expect(pack(order)).rejects.toMatchObject(refusal("Nothing of this Order is left"));
      expect((await ofOrder(order)).parcels).toMatchObject([
        { things: 1, label: null },
        { things: 2, label: null },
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
      expect((await ofOrder(second)).to_pack).not.toBeNull();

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

    it("takes a Parcel apart again, and leaves pickups and cancelled Orders out", async () => {
      const order = await shop.buy("apart@example.com", IN_TENERIFE, HOME);
      const pickup = await shop.buy("pickup@example.com", IN_TENERIFE, "Recogida en la tienda");
      const cancelled = await shop.buy("cancelled@example.com", IN_TENERIFE, HOME);
      await api.post(`/admin/orders/${cancelled.id}/cancel`, {}, operator);
      expect((await board()).to_pack.map(({ order_id: id }) => id)).toEqual([order.id]);
      expect(await ofOrder(pickup)).toEqual({ is_delivery: false, to_pack: null, parcels: [] });

      const {
        packed: [parcel],
      } = await pack(order);
      await api.post(
        `/admin/orders/${order.id}/fulfillments/${parcel?.id}/cancel`,
        { no_notification: true },
        operator,
      );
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

import type { HttpTypes } from "@medusajs/framework/types";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { handoverLink } from "~/email/pickup-code";
import { onlyCreated } from "~/territory/created";
import { openShop } from "../utils/open-shop";
import { signInAsOperator } from "../utils/operator";
import { IN_TENERIFE } from "../utils/shopper";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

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

    /** Does what the "Fulfill items" page of the admin does. */
    const prepare = async (
      { id, items }: HttpTypes.StoreOrder,
      { quantity = 1, ...options }: { quantity?: number; no_notification?: boolean } = {},
    ): Promise<HttpTypes.AdminOrderFulfillment> => {
      const { data } = await api.post(
        `/admin/orders/${id}/fulfillments?fields=+fulfillments.*`,
        { items: [{ id: onlyCreated(items ?? [], "line item").id, quantity }], ...options },
        operator,
      );

      return data.order.fulfillments.at(-1);
    };

    const ship = (
      { id, items }: HttpTypes.StoreOrder,
      parcel: HttpTypes.AdminOrderFulfillment,
      { trackingUrl = "#", ...options }: { trackingUrl?: string; no_notification?: boolean } = {},
      quantity = 1,
    ) =>
      api.post(
        `/admin/orders/${id}/fulfillments/${parcel.id}/shipments`,
        {
          items: [{ id: onlyCreated(items ?? [], "line item").id, quantity }],
          labels: [{ tracking_number: "ES123", tracking_url: trackingUrl, label_url: "#" }],
          ...options,
        },
        operator,
      );

    const emailsOf = async ({ id }: { id: string }) =>
      (await api.get(`/admin/orders/${id}/emails`, operator)).data.emails;

    it("tells the Shopper that the parcel left, with the page of the carrier", async () => {
      const order = await shop.buy("home@example.com", IN_TENERIFE, "Envío a domicilio", 2);
      const parcel = await prepare(order, { quantity: 2 });
      expect(await emailsOf(order)).toHaveLength(1);

      await ship(order, parcel, { trackingUrl: "https://carrier.example/ES123" }, 2);

      const { subject, text, html } = await shop.emailAbout("home@example.com", "va de camino");
      expect(subject).toBe(`Tu pedido ${order.display_id} va de camino`);
      expect(text).toContain("Ya va de camino\nTu pedido ya salió de la tienda.");
      expect(text).toContain("Seguir el envío: https://carrier.example/ES123");
      expect(text).toContain("Jabón de aloe vera, 100 g · 2 unidades");
      expect(text).toContain(
        "Dirección de entrega\nCarmen Pérez\nCalle Ejemplo 12\n38001 Santa Cruz de Tenerife",
      );
      expect(html).toContain('href="https://carrier.example/ES123"');
      expect(shop.resend.filesFor("home@example.com")).toContain("bloom.png");
    });

    it("says that a parcel holds a part of the Order, and shows no link without a page", async () => {
      const order = await shop.buy("part@example.com", IN_TENERIFE, "Envío a domicilio", 3);
      await ship(order, await prepare(order));

      const { subject, text, html } = await shop.emailAbout("part@example.com", "va de camino");
      expect(subject).toBe(`Una parte de tu pedido ${order.display_id} va de camino`);
      expect(text).toContain("Una parte de tu pedido ya salió de la tienda.");
      expect(text).toContain("Jabón de aloe vera, 100 g\n");
      expect(html).not.toContain("Seguir el envío");
    });

    it("tells the Shopper that the Order waits in the shop, as soon as it is ready", async () => {
      const order = await shop.buy("pickup@example.com", IN_TENERIFE, "Recogida en la tienda");
      await prepare(order);

      const { subject, text } = await shop.emailAbout("pickup@example.com", "te espera");
      expect(subject).toBe(`Tu pedido ${order.display_id} te espera en la tienda`);
      expect(text).toContain(`Pedido ${order.display_id}`);
      expect(text).toContain(
        "Recogida en la tienda\nMIZONA ECOLÓGICA\nCalle de la Tienda 3\n38201 La Laguna",
      );
      expect(shop.resend.filesFor("pickup@example.com")).toContain("code.png");
    });

    it("leads the code of a pickup to its handover, which an Operator does once", async () => {
      const order = await shop.buy("counter@example.com", IN_TENERIFE, "Recogida en la tienda", 2);
      const parcel = await prepare(order, { quantity: 2 });

      const { pathname } = new URL(handoverLink(parcel.id));
      const scanned = await api.get(pathname, { maxRedirects: 0, validateStatus: null });
      expect(scanned).toMatchObject({
        status: 302,
        headers: { location: `/app/handover/${parcel.id}` },
      });
      await expect(api.get("/R/416429")).rejects.toMatchObject({ response: { status: 404 } });

      const path = `/admin/handovers/${parcel.id}`;
      await expect(api.get(path)).rejects.toMatchObject({ response: { status: 401 } });
      expect((await api.get(path, operator)).data.handover).toMatchObject({
        order_id: order.id,
        order_number: order.display_id,
        shopper: "Carmen Pérez",
        items: [{ name: "Jabón de aloe vera", variant: "100 g", quantity: 2, picture: null }],
        is_whole_order: true,
        is_cancelled: false,
        handed_over_at: null,
      });

      const { data: first } = await api.post(path, {}, operator);
      const { data: second } = await api.post(path, {}, operator);
      expect(first.handover.handed_over_at).toEqual(expect.any(String));
      expect(second).toEqual(first);
    });

    it("says nothing when the Operator asks for silence", async () => {
      const order = await shop.buy("silent@example.com", IN_TENERIFE, "Envío a domicilio");
      await ship(order, await prepare(order), { no_notification: true });

      expect(await emailsOf(order)).toMatchObject([
        { kind: "order-confirmation" },
        { kind: "on-its-way", state: "none", to: null },
      ]);
    });

    it("shows an Operator each email of an Order, and sends the right one again", async () => {
      const order = await shop.buy("again@example.com", IN_TENERIFE, "Recogida en la tienda");
      const parcel = await prepare(order);
      await until(async () =>
        (await emailsOf(order)).every(({ state }: { state: string }) => state === "sent"),
      );

      const { data } = await api.post(
        `/admin/orders/${order.id}/emails`,
        { about: parcel.id },
        operator,
      );

      expect(data.emails).toMatchObject([
        { kind: "order-confirmation", about: order.id, state: "sent" },
        { kind: "ready-in-shop", about: parcel.id, state: "sent" },
      ]);
      const subjects = (await shop.inboxOf("again@example.com")).map(({ subject }) => subject);
      expect(subjects.filter((subject) => subject.includes("te espera"))).toHaveLength(2);
      await expect(
        api.post(`/admin/orders/${order.id}/emails`, { about: "ful_other" }, operator),
      ).rejects.toMatchObject({ response: { status: 404 } });
    });
  },
});

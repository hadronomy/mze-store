import type { HttpTypes } from "@medusajs/framework/types";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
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
      expect(text).toContain("Tu pedido va de camino.\nAcaba de salir de la tienda.");
      expect(text).toContain("Seguir el envío: https://carrier.example/ES123");
      expect(text).toContain("Jabón de aloe vera, 100 g · 2 unidades");
      expect(text).toContain("Va a\nCarmen Pérez\nCalle Ejemplo 12\n38001 Santa Cruz de Tenerife");
      expect(html).toContain('href="https://carrier.example/ES123"');
      expect(shop.resend.picturesFor("home@example.com")).toContain("bloom.png");
    });

    it("says that a parcel holds a part of the Order, and shows no link without a page", async () => {
      const order = await shop.buy("part@example.com", IN_TENERIFE, "Envío a domicilio", 3);
      await ship(order, await prepare(order));

      const { text, html } = await shop.emailAbout("part@example.com", "va de camino");
      expect(text).toContain("Este paquete lleva una parte de tu pedido.");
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
        "Recógelo en\nMIZONA ECOLÓGICA\nCalle de la Tienda 3\n38201 La Laguna",
      );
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
        { fulfillment_id: parcel.id },
        operator,
      );

      expect(data.emails).toMatchObject([
        { kind: "order-confirmation", fulfillment_id: null, state: "sent" },
        { kind: "ready-in-shop", fulfillment_id: parcel.id, state: "sent" },
      ]);
      const subjects = (await shop.inboxOf("again@example.com")).map(({ subject }) => subject);
      expect(subjects.filter((subject) => subject.includes("te espera"))).toHaveLength(2);
      await expect(
        api.post(`/admin/orders/${order.id}/emails`, { fulfillment_id: "ful_other" }, operator),
      ).rejects.toMatchObject({ response: { status: 404 } });
    });
  },
});

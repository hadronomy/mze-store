import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { sendOrderEmailWorkflow } from "~/workflows/send-order-email";
import { openShop } from "../utils/open-shop";
import { signInAsOperator } from "../utils/operator";
import { IN_MADRID, IN_TENERIFE } from "../utils/shopper";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shop: Awaited<ReturnType<typeof openShop>>;

    beforeAll(async () => {
      shop = await openShop(getContainer(), api.defaults.baseURL);
    });

    afterAll(() => shop?.close());

    const firstEmailOf = (address: string) => shop.emailAbout(address, "está confirmado");

    const operatorOf = () =>
      signInAsOperator(getContainer(), api, {
        email: "operator@mze.store",
        password: "supersecret",
      });

    it("tells the Shopper what they bought, what they paid, and where it goes", async () => {
      const order = await shop.buy("home@example.com", IN_TENERIFE, "Envío a domicilio", 2);

      const { from, subject, text, html } = await firstEmailOf("home@example.com");

      expect(from).toBe(process.env["EMAIL_FROM"]);
      expect(subject).toBe(`Tu pedido ${order.display_id} está confirmado`);
      expect(text).toContain(`Pedido ${order.display_id}`);
      expect(text).toContain(
        [
          "Jabón de aloe vera, 100 g · 2 unidades: 21,40 €",
          "Envío a domicilio: 4,95 €",
          "Total pagado: 26,35 €",
          "Incluye 1,72 € de IGIC (7 %)",
        ].join("\n"),
      );
      expect(text).toContain(
        "Dirección de entrega\nCarmen Pérez\nCalle Ejemplo 12\n38001 Santa Cruz de Tenerife",
      );
      expect(html).toContain("26,35 €");
      expect(html).toContain('src="cid:bud"');
      expect(shop.resend.filesFor("home@example.com").toSorted()).toEqual([
        "bud.png",
        "drop.png",
        "flower-later.png",
        "leaf-later.png",
      ]);
    });

    it("gives each Order six random digits, which an Operator can search", async () => {
      const operator = await operatorOf();
      const first = await shop.buy("first@example.com", IN_TENERIFE, "Envío a domicilio");
      const second = await shop.buy("second@example.com", IN_TENERIFE, "Envío a domicilio");

      expect(String(first.display_id)).toMatch(/^[1-9]\d{5}$/);
      expect(String(second.display_id)).toMatch(/^[1-9]\d{5}$/);
      const { data } = await api.get(`/admin/orders?q=${first.display_id}`, operator);
      expect(data.orders).toMatchObject([{ id: first.id }]);
    });

    it("tells where the shop is when the Shopper collects the Order", async () => {
      await shop.buy("pickup@example.com", IN_TENERIFE, "Recogida en la tienda");

      const { text } = await firstEmailOf("pickup@example.com");
      expect(text).toContain("Recogida en la tienda: Gratis");
      expect(text).toContain(
        "Recogida en la tienda\nMIZONA ECOLÓGICA\nCalle de la Tienda 3\n38201 La Laguna",
      );
    });

    it("names the tax of the Peninsula", async () => {
      await shop.buy("madrid@example.com", IN_MADRID, "Envío a domicilio");

      expect((await firstEmailOf("madrid@example.com")).text).toContain("de IVA (21 %)");
    });

    it("tries again when Resend is down, and never sends a second email", async () => {
      shop.resend.failNextTo("again@example.com");
      const { id } = await shop.buy("again@example.com", IN_TENERIFE, "Envío a domicilio");
      await firstEmailOf("again@example.com");

      await sendOrderEmailWorkflow(getContainer()).run({
        input: { about: { type: "order", id }, again: false },
      });

      expect(await shop.resend.inboxOf("again@example.com")).toHaveLength(1);
      expect(
        await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ resource_id: id }),
      ).toMatchObject([{ status: "success", to: "again@example.com" }]);
    });

    it("sends one more email to the corrected address when an Operator asks", async () => {
      const operator = await operatorOf();
      const { id } = await shop.buy("tpyo@example.com", IN_TENERIFE, "Envío a domicilio");
      await firstEmailOf("tpyo@example.com");
      const path = `/admin/orders/${id}/emails`;
      await until(async () => (await api.get(path, operator)).data.emails[0].state === "sent");

      await getContainer()
        .resolve(Modules.ORDER)
        .updateOrders([{ id, email: "typo@example.com" }]);
      const { data } = await api.post(path, { about: id }, operator);

      expect(data.emails[0]).toMatchObject({ state: "sent", to: "typo@example.com" });
      expect(await shop.resend.inboxOf("typo@example.com")).toHaveLength(1);
      expect(await shop.resend.inboxOf("tpyo@example.com")).toHaveLength(1);
    });

    it("tells an Operator that an email failed, and sends one for two clicks", async () => {
      const operator = await operatorOf();
      const { id } = await shop.buy("clicks@example.com", IN_TENERIFE, "Envío a domicilio");
      await firstEmailOf("clicks@example.com");
      const path = `/admin/orders/${id}/emails`;

      shop.resend.failNextTo("clicks@example.com");
      const { data } = await api.post(path, { about: id }, operator);
      expect(data.emails[0]).toMatchObject({ state: "failed" });
      await until(async () => (await api.get(path, operator)).data.emails[0].state === "sent");

      await Promise.allSettled([
        api.post(path, { about: id }, operator),
        api.post(path, { about: id }, operator),
      ]);
      expect(await shop.resend.inboxOf("clicks@example.com")).toHaveLength(3);
    });
  },
});

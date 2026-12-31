import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import drawOrderNumbers from "~/migration-scripts/004-order-numbers";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { onlyCreated } from "~/territory/created";
import { sendOrderConfirmationWorkflow } from "~/workflows/send-order-confirmation";
import { signInAsOperator } from "../utils/operator";
import { startResend } from "../utils/resend";
import { createSoap, IN_MADRID, IN_TENERIFE, shopperOf } from "../utils/shopper";
import { startStripe } from "../utils/stripe";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

/** Intl puts a hard space before the €. */
const readable = (text: string) => text.replaceAll("\u00a0", " ");

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shopper: ReturnType<typeof shopperOf>;
    let stripe: Awaited<ReturnType<typeof startStripe>>;
    let resend: Awaited<ReturnType<typeof startResend>>;

    beforeAll(async () => {
      // The test runner applies the migrations of Medusa, and not our scripts.
      await drawOrderNumbers({ container: getContainer() });
      const seeded = await seedTerritory(getContainer(), SPAIN_DECLARATION);
      const soap = await createSoap(getContainer(), seeded);
      const { publishableKey } = await seedTerritoryProbe(getContainer(), seeded);
      shopper = shopperOf(api.defaults.baseURL, seeded, soap, publishableKey);
      stripe = await startStripe(api.defaults.baseURL);
      resend = await startResend();
    });

    afterAll(async () => {
      await stripe?.stop();
      await resend?.stop();
    });

    /** Each Shopper has an address of their own, so each inbox holds one Order. */
    const buy = async (
      email: string,
      address: typeof IN_TENERIFE,
      option: string,
      quantity = 1,
    ) => {
      const { id } = await shopper.fillCart(address, quantity, email);
      await shopper.choose(id, option);
      const session = await shopper.startPayment(id);
      await stripe.pay(String(session.data.id));
      const bought = await shopper.complete(id);
      if (bought.type !== "order") {
        throw new Error("The Cart did not become an Order.");
      }

      return bought.order;
    };

    const firstEmailOf = async (address: string) => {
      await until(async () => (await resend.inboxOf(address)).length > 0);
      const email = onlyCreated(await resend.inboxOf(address), "email");

      return { ...email, text: readable(email.text), html: readable(email.html) };
    };

    it("tells the Shopper what they bought, what they paid, and where it goes", async () => {
      const order = await buy("home@example.com", IN_TENERIFE, "Envío a domicilio", 2);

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
        "Lo enviamos a\nCarmen Pérez\nCalle Ejemplo 12\n38001 Santa Cruz de Tenerife",
      );
      expect(html).toContain("26,35 €");
      expect(html).toContain('src="cid:bud"');
      expect(resend.picturesFor("home@example.com").toSorted()).toEqual([
        "bud.png",
        "drop.png",
        "flower-later.png",
        "leaf-later.png",
      ]);
    });

    it("gives each Order six random digits, which an Operator can search", async () => {
      const operator = await signInAsOperator(getContainer(), api, {
        email: "operator@mze.store",
        password: "supersecret",
      });
      const first = await buy("first@example.com", IN_TENERIFE, "Envío a domicilio");
      const second = await buy("second@example.com", IN_TENERIFE, "Envío a domicilio");

      expect(String(first.display_id)).toMatch(/^[1-9]\d{5}$/);
      expect(String(second.display_id)).toMatch(/^[1-9]\d{5}$/);
      const { data } = await api.get(`/admin/orders?q=${first.display_id}`, operator);
      expect(data.orders).toMatchObject([{ id: first.id }]);
    });

    it("tells where the shop is when the Shopper collects the Order", async () => {
      const container = getContainer();
      const locations = container.resolve(Modules.STOCK_LOCATION);
      const shop = onlyCreated(await locations.listStockLocations({}), "stock location");
      await locations.updateStockLocations(shop.id, {
        name: "MIZONA ECOLÓGICA",
        address: {
          address_1: "Calle de la Tienda 3",
          city: "La Laguna",
          postal_code: "38201",
          country_code: "es",
        },
      });

      await buy("pickup@example.com", IN_TENERIFE, "Recogida en la tienda");

      const { text } = await firstEmailOf("pickup@example.com");
      expect(text).toContain("Recogida en la tienda: Gratis");
      expect(text).toContain(
        "Lo recoges en\nMIZONA ECOLÓGICA\nCalle de la Tienda 3\n38201 La Laguna",
      );
    });

    it("names the tax of the Peninsula", async () => {
      await buy("madrid@example.com", IN_MADRID, "Envío a domicilio");

      expect((await firstEmailOf("madrid@example.com")).text).toContain("de IVA (21 %)");
    });

    it("tries again when Resend is down, and never sends a second email", async () => {
      resend.failNext(1);
      const { id } = await buy("again@example.com", IN_TENERIFE, "Envío a domicilio");
      await firstEmailOf("again@example.com");

      await sendOrderConfirmationWorkflow(getContainer()).run({
        input: { orderId: id, again: false },
      });

      expect(await resend.inboxOf("again@example.com")).toHaveLength(1);
      expect(
        await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ resource_id: id }),
      ).toMatchObject([{ status: "success", to: "again@example.com" }]);
    });

    it("sends one more email to the corrected address when an Operator asks", async () => {
      const operator = await signInAsOperator(getContainer(), api, {
        email: "operator@mze.store",
        password: "supersecret",
      });
      const { id } = await buy("tpyo@example.com", IN_TENERIFE, "Envío a domicilio");
      await firstEmailOf("tpyo@example.com");
      const path = `/admin/orders/${id}/confirmation`;
      await until(
        async () => (await api.get(path, operator)).data.order_confirmation.state === "sent",
      );

      await getContainer()
        .resolve(Modules.ORDER)
        .updateOrders([{ id, email: "typo@example.com" }]);
      const { data } = await api.post(path, {}, operator);

      expect(data.order_confirmation).toMatchObject({ state: "sent", to: "typo@example.com" });
      expect(await resend.inboxOf("typo@example.com")).toHaveLength(1);
      expect(await resend.inboxOf("tpyo@example.com")).toHaveLength(1);
    });

    it("tells an Operator that an email failed, and sends one for two clicks", async () => {
      const operator = await signInAsOperator(getContainer(), api, {
        email: "operator@mze.store",
        password: "supersecret",
      });
      const { id } = await buy("clicks@example.com", IN_TENERIFE, "Envío a domicilio");
      await firstEmailOf("clicks@example.com");
      const path = `/admin/orders/${id}/confirmation`;

      resend.failNext(1);
      const { data } = await api.post(path, {}, operator);
      expect(data.order_confirmation).toMatchObject({ state: "failed" });
      await until(
        async () => (await api.get(path, operator)).data.order_confirmation.state === "sent",
      );

      await Promise.allSettled([api.post(path, {}, operator), api.post(path, {}, operator)]);
      expect(await resend.inboxOf("clicks@example.com")).toHaveLength(3);
    });
  },
});

import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";
import { createSoap, IN_TENERIFE, shopperOf } from "../utils/shopper";
import { signInAsOperator } from "../utils/operator";
import { startResend } from "../utils/resend";
import { startStripe } from "../utils/stripe";
import { until } from "../utils/until";

jest.setTimeout(120 * 1000);

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let shopper: ReturnType<typeof shopperOf>;
    let stripe: Awaited<ReturnType<typeof startStripe>>;
    let resend: Awaited<ReturnType<typeof startResend>>;

    beforeAll(async () => {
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

    /** A guest in Tenerife with one soap, home delivery, and a payment that waits. */
    const atPayment = async () => {
      const { id: cartId } = await shopper.fillCart(IN_TENERIFE);
      await shopper.choose(cartId, "Envío a domicilio");
      const session = await shopper.startPayment(cartId);

      return { cartId, session, intentId: String(session.data.id) };
    };

    const ordersOf = async (cartId: string) => {
      const { data } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "order_cart",
          fields: ["order.id", "order.payment_collections.*"],
          filters: { cart_id: cartId },
        });

      return data.map(({ order }) => order);
    };

    const PAID = {
      payment_collections: [
        expect.objectContaining({ status: "completed", captured_amount: expect.closeTo(15.65, 4) }),
      ],
    };

    it("asks Stripe to take what the Shopper sees, at once, with any method of the account", async () => {
      const { session, intentId } = await atPayment();

      expect(intentId).toMatch(/^pi_/);
      // 10.70 € for the soap and 4.95 € for the delivery, both with IGIC.
      expect(stripe.sent.at(-1)).toMatchObject({
        path: "/v1/payment_intents",
        form: {
          amount: "1565",
          currency: "eur",
          capture_method: "automatic",
          "automatic_payment_methods[enabled]": "true",
          "metadata[session_id]": session.id,
        },
      });
    });

    it("makes an Order for a guest only when the money is there", async () => {
      const { cartId, intentId } = await atPayment();
      await expect(shopper.complete(cartId)).rejects.toThrow("was not authorized");

      await stripe.pay(intentId);

      expect(await shopper.complete(cartId)).toMatchObject({
        type: "order",
        order: { email: "carmen@example.com" },
      });
      expect(await ordersOf(cartId)).toMatchObject([PAID]);
    });

    // Medusa waits five seconds before it reads a webhook, so that the browser can be first.
    it("makes one Order when only the webhook comes, and when both come, and none for a forged one", async () => {
      const [closed, both, forged] = [await atPayment(), await atPayment(), await atPayment()];
      await Promise.all([closed, both].map(({ intentId }) => stripe.pay(intentId)));
      await shopper.complete(both.cartId);

      await stripe.report(forged.intentId, "whsec_somebody_else");
      await stripe.report(both.intentId);
      await stripe.report(closed.intentId);
      await until(async () => (await ordersOf(closed.cartId)).length > 0);

      expect(await ordersOf(closed.cartId)).toMatchObject([PAID]);
      expect(await ordersOf(both.cartId)).toMatchObject([PAID]);
      expect(await ordersOf(forged.cartId)).toEqual([]);
    });

    it("gives the money back when nobody can send the Cart any more", async () => {
      const { cartId, intentId } = await atPayment();
      await stripe.pay(intentId);
      await shopper.moveTo(cartId, { ...IN_TENERIFE, postal_code: "28001" });

      await stripe.report(intentId);
      const refunds = () => stripe.sent.filter(({ path }) => path === "/v1/refunds");
      await until(async () => refunds().length > 0);

      expect(refunds()).toMatchObject([{ form: { amount: "1565", payment_intent: intentId } }]);
      expect(await ordersOf(cartId)).toEqual([]);
    });

    it("tells an Operator how Shoppers pay, and that they get their emails", async () => {
      const { cartId, intentId } = await atPayment();
      await stripe.pay(intentId);
      await stripe.report(intentId);
      const operator = await signInAsOperator(getContainer(), api, {
        email: "operator@example.com",
        password: "supersecret",
      });
      const statusOf = async () => (await api.get("/admin/checkout/status", operator)).data;
      await until(async () => (await ordersOf(cartId)).length > 0);
      await until(async () => (await statusOf()).emails.latest?.state === "sent");

      expect(await statusOf()).toEqual({
        payment: { mode: "test", methods: ["card", "bizum"] },
        emails: {
          is_on: true,
          from: "MIZONA ECOLÓGICA <pedidos@example.com>",
          latest: { kind: "order-confirmation", state: "sent", at: expect.any(String) },
        },
      });
    });
  },
});

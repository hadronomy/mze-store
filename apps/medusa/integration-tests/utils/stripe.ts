import { z } from "@medusajs/framework/zod";
import { createHmac } from "node:crypto";
import { ONE_USE, standInFor } from "./stand-in";

const SECRET = process.env["STRIPE_WEBHOOK_SECRET"] ?? "";

const Intent = z.looseObject({ amount: z.number(), status: z.string() });

interface Sent {
  readonly path: string;
  readonly form: Readonly<Record<string, string>>;
}

/** What Emulate does not know: it agrees to a refund, and offers what a shop in Spain would. */
const ANSWERS = new Map<string, [status: number, body: string]>([
  ["/v1/refunds", [200, JSON.stringify({ id: "re_test", object: "refund" })]],
  [
    "/v1/payment_method_configurations",
    [
      200,
      JSON.stringify({
        object: "list",
        data: [
          { id: "pmc_other", is_default: false, ideal: { available: true } },
          {
            id: "pmc_shop",
            is_default: true,
            card: { available: true },
            bizum: { available: true },
            klarna: { available: false },
          },
        ],
      }),
    ],
  ],
]);

/**
 * Emulate keeps the Payment Intents. The rest comes from the answers above.
 *
 * Nock brings each request to them, because the client inside Medusa always
 * calls the real host. Any other request to the internet fails.
 */
export async function startStripe(baseUrl: string) {
  const { default: nock } = await import("nock");
  const sent: Array<Sent> = [];
  const stripe = await standInFor("stripe", (path, body) => {
    if (body) {
      sent.push({ path, form: Object.fromEntries(new URLSearchParams(body)) });
    }

    return ANSWERS.get(path);
  });

  if (!nock.isActive()) {
    nock.activate();
  }
  nock.disableNetConnect();
  nock.enableNetConnect(/^(127\.0\.0\.1|localhost)(:\d+)?$/);
  const host = nock("https://api.stripe.com").persist();
  host.get(/^\//).reply(stripe.answer);
  host.post(/^\//).reply(stripe.answer);

  const ask = async (path: string, method: "GET" | "POST" = "GET") => {
    const response = await fetch(`${stripe.url}/v1/payment_intents/${path}`, {
      method,
      headers: { Authorization: "Bearer sk_test_integration", ...ONE_USE },
    });

    return Intent.parse(await response.json());
  };

  return {
    /** Every change that Medusa asked Stripe for, oldest first. */
    sent: sent as ReadonlyArray<Sent>,

    /** The Shopper pays in the browser. Medusa does not hear of it. */
    pay: (intentId: string) => ask(`${intentId}/confirm`, "POST"),

    /** What Stripe thinks of a payment. Nobody can pay a `canceled` one. */
    statusOf: async (intentId: string) => (await ask(intentId)).status,

    /** Stripe tells Medusa about the payment, in the way that Stripe signs it. */
    report: async (intentId: string, secret = SECRET) => {
      const intent = await ask(intentId);
      const body = JSON.stringify({
        id: `evt_${intentId}`,
        object: "event",
        type: "payment_intent.succeeded",
        data: { object: { ...intent, amount_received: intent.amount } },
      });
      const time = Math.floor(Date.now() / 1000);
      const signature = createHmac("sha256", secret).update(`${time}.${body}`).digest("hex");

      await fetch(`${baseUrl}/hooks/payment/stripe_stripe`, {
        method: "POST",
        body,
        headers: {
          ...ONE_USE,
          "Content-Type": "application/json",
          "Stripe-Signature": `t=${time},v1=${signature}`,
        },
      });
    },

    stop: async () => {
      nock.cleanAll();
      nock.enableNetConnect();
      // Each suite loads a nock of its own, which wraps the network of the whole
      // process. One that stays keeps its suite in memory, with all of Medusa.
      nock.restore();
      await stripe.close();
    },
  };
}

import { z } from "@medusajs/framework/zod";
import { createHmac } from "node:crypto";

const SECRET = process.env["STRIPE_WEBHOOK_SECRET"] ?? "";

const Intent = z.looseObject({ amount: z.number() });

interface Sent {
  readonly path: string;
  readonly form: Readonly<Record<string, string>>;
}

/**
 * Stands between Medusa and Stripe. Emulate keeps the Payment Intents, and Nock
 * brings Medusa's requests to it, because the Stripe provider has no option for
 * another host. Any other request to the internet fails.
 *
 * Emulate knows no refunds, so this writes them down and agrees.
 */
export async function startStripe(baseUrl: string) {
  const { default: nock } = await import("nock");
  const { createEmulator } = await import("emulate");
  const emulator = await createEmulator({ service: "stripe", port: 0 });
  const sent: Array<Sent> = [];

  const answer = async (request: Request): Promise<[number, string, Record<string, string>]> => {
    const { pathname, search } = new URL(request.url);
    const body = await request.text();
    if (request.method === "POST") {
      sent.push({ path: pathname, form: Object.fromEntries(new URLSearchParams(body)) });
    }
    if (pathname === "/v1/refunds") {
      return [200, JSON.stringify({ id: "re_test", object: "refund" }), {}];
    }
    const response = await fetch(`${emulator.url}${pathname}${search}`, {
      method: request.method,
      headers: {
        Authorization: request.headers.get("authorization") ?? "",
        "Content-Type": request.headers.get("content-type") ?? "",
      },
      ...(request.method === "POST" && { body }),
    });

    return [response.status, await response.text(), { "Content-Type": "application/json" }];
  };

  nock.disableNetConnect();
  nock.enableNetConnect(/^(127\.0\.0\.1|localhost)(:\d+)?$/);
  nock("https://api.stripe.com")
    .persist()
    .get(/^\/v1\//)
    .reply(answer);
  nock("https://api.stripe.com")
    .persist()
    .post(/^\/v1\//)
    .reply(answer);

  const ask = async (path: string, method: "GET" | "POST" = "GET") => {
    const response = await fetch(`${emulator.url}/v1/payment_intents/${path}`, {
      method,
      headers: { Authorization: "Bearer sk_test_integration" },
    });

    return Intent.parse(await response.json());
  };

  return {
    /** Every change that Medusa asked Stripe for, oldest first. */
    sent: sent as ReadonlyArray<Sent>,

    /** The Shopper pays in the browser. Medusa does not hear of it. */
    pay: (intentId: string) => ask(`${intentId}/confirm`, "POST"),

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
          "Content-Type": "application/json",
          "Stripe-Signature": `t=${time},v1=${signature}`,
        },
      });
    },

    stop: async () => {
      nock.cleanAll();
      nock.enableNetConnect();
      await emulator.close();
    },
  };
}

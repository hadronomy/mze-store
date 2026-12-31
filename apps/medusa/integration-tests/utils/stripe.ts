import { z } from "@medusajs/framework/zod";
import { createHmac } from "node:crypto";
import { standInFor } from "./stand-in";

const SECRET = process.env["STRIPE_WEBHOOK_SECRET"] ?? "";

const Intent = z.looseObject({ amount: z.number() });

interface Sent {
  readonly path: string;
  readonly form: Readonly<Record<string, string>>;
}

/** Emulate keeps the Payment Intents. It knows no refunds, so this writes them down and agrees. */
export async function startStripe(baseUrl: string) {
  const sent: Array<Sent> = [];
  const stripe = await standInFor("stripe", (path, body) => {
    if (body) {
      sent.push({ path, form: Object.fromEntries(new URLSearchParams(body)) });
    }

    return path === "/v1/refunds"
      ? [200, JSON.stringify({ id: "re_test", object: "refund" })]
      : undefined;
  });

  const ask = async (path: string, method: "GET" | "POST" = "GET") => {
    const response = await fetch(`${stripe.url}/v1/payment_intents/${path}`, {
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

    stop: stripe.stop,
  };
}

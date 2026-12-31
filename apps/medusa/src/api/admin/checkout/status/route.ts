import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import { latestMail, MAIL_KINDS, MAIL_STATE } from "~/email/mail";
import { ENV } from "~/environment";
import { readPaymentMethods } from "~/payment/methods";
import type { CheckoutStatusResponse } from "./types";

async function readPayment(): Promise<CheckoutStatusResponse["payment"]> {
  const key = ENV.STRIPE_API_KEY;

  return key
    ? {
        mode: key.startsWith("sk_live_") ? "live" : "test",
        methods: await readPaymentMethods(key),
      }
    : { mode: "off", methods: null };
}

/** Tells the checkout page if payments and emails work. It is apart from the settings, because Stripe can be slow. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<CheckoutStatusResponse>,
): Promise<void> {
  const [payment, latest] = await Promise.all([readPayment(), latestMail(req.scope)]);

  res.json({
    payment,
    emails: {
      is_on: ENV.RESEND_API_KEY !== undefined,
      from: ENV.EMAIL_FROM ?? null,
      latest: latest
        ? {
            kind: z.enum(MAIL_KINDS).parse(latest.template),
            state: MAIL_STATE[latest.status],
            at: new Date(latest.created_at).toISOString(),
          }
        : null,
    },
  });
}

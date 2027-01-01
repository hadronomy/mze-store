import type { PaymentDTO } from "@medusajs/framework/types";
import { z } from "@medusajs/framework/zod";
import Stripe from "stripe";
import { ENV } from "~/environment";
import { STRIPE_PAYMENT_PROVIDER_ID, WITHOUT_STRIPE_ACCOUNT } from "./stripe";

/** What Stripe knows about the way a Shopper paid. */
const Charge = z.object({
  payment_method_details: z.object({
    type: z.string(),
    card: z.object({ last4: z.string() }).nullish(),
  }),
});

const NAMES = new Map([
  ["card", "Tarjeta"],
  ["bizum", "Bizum"],
  ["sepa_debit", "Domiciliación"],
]);
const UNKNOWN = "Pago en línea";

/** How an Invoice calls a payment: “Tarjeta ···· 4242”. */
export async function labelOf({ data, provider_id: provider }: PaymentDTO): Promise<string> {
  const intentId = z.object({ id: z.string() }).safeParse(data);
  if (provider !== STRIPE_PAYMENT_PROVIDER_ID || !intentId.success) {
    return UNKNOWN;
  }
  const { latest_charge: latest } = await new Stripe(
    ENV.STRIPE_API_KEY ?? WITHOUT_STRIPE_ACCOUNT.apiKey,
    {
      timeout: 5000,
    },
  ).paymentIntents.retrieve(intentId.data.id, { expand: ["latest_charge"] });
  const charge = Charge.safeParse(latest);
  if (!charge.success) {
    return UNKNOWN;
  }
  const { type, card } = charge.data.payment_method_details;
  const name = NAMES.get(type) ?? UNKNOWN;

  return card ? `${name} ···· ${card.last4}` : name;
}

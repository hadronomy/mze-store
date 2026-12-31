import { z } from "@medusajs/framework/zod";
import Stripe from "stripe";

const Offered = z.object({ available: z.literal(true) });

/**
 * What Stripe offers a Shopper, by its Stripe name.
 *
 * The Dashboard decides it, and a payment names no methods, so the default
 * configuration of the account applies. Nothing when Stripe does not answer
 * soon: the page that asks has more to show than this.
 */
export async function readPaymentMethods(apiKey: string): Promise<ReadonlyArray<string> | null> {
  try {
    const { data } = await new Stripe(apiKey, {
      timeout: 3000,
      maxNetworkRetries: 0,
    }).paymentMethodConfigurations.list();
    const own = data.find(({ is_default: isDefault }) => isDefault);

    return Object.entries(own ?? {}).flatMap(([name, method]) =>
      Offered.safeParse(method).success ? [name] : [],
    );
  } catch {
    return null;
  }
}

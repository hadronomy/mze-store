import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import {
  addShippingMethodToCartWorkflow,
  completeCartWorkflow,
  createCartWorkflow,
  createPaymentCollectionForCartWorkflow,
  createPaymentSessionsWorkflow,
  listShippingOptionsForCartWorkflow,
} from "@medusajs/medusa/core-flows";
import { setTimeout } from "node:timers/promises";
import { ENV as RESOLVED } from "varlock/init-server";
import { STRIPE_PAYMENT_PROVIDER_ID } from "~/payment/stripe";
import { onlyCreated } from "~/territory/created";
import { seedTerritoryProbe } from "~/territory/probe";
import { seedTerritory } from "~/territory/seed";
import { SPAIN, SPAIN_DECLARATION } from "~/territory/spain";
// oxlint-disable-next-line import/no-relative-parent-imports -- Varlock writes this file beside the schema.
import type { CoercedEnvSchema } from "../../env";

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Varlock validated the values against the schema that generates this type.
const ENV = RESOLVED as Readonly<CoercedEnvSchema>;

/** Medusa types the Shipping Options of a Cart as `any`. */
const Choice = z.object({ id: z.string() });

/** Resend accepts this address and delivers to nobody, so a real key is safe too. */
const EMAIL = "delivered+carmen@resend.dev";
const EMAIL_PATIENCE_MS = 30_000;

/**
 * Buys the probe Product as a guest, from the Cart to the Order Confirmation.
 *
 * It pays with Stripe's own test card, on the server, so nobody types a card. A
 * live key is refused, because this would charge it.
 */
export default async function buy({ container }: ExecArgs): Promise<void> {
  const key = ENV.STRIPE_API_KEY;
  if (!key?.startsWith("sk_test_")) {
    throw new Error("A sample Order needs a Stripe test key, or the stand-in of `mze dev`.");
  }

  const territory = await seedTerritory(container, SPAIN_DECLARATION);
  const { productId } = await seedTerritoryProbe(container, territory);
  const variants = await container
    .resolve(Modules.PRODUCT)
    .listProductVariants({ product_id: productId });

  const { result: cart } = await createCartWorkflow(container).run({
    input: {
      region_id: territory.regionId,
      sales_channel_id: territory.salesChannelId,
      email: EMAIL,
      shipping_address: {
        first_name: "Carmen",
        last_name: "Pérez",
        address_1: "Calle Ejemplo 12",
        city: "Santa Cruz de Tenerife",
        country_code: SPAIN,
        postal_code: "38001",
        province: "es-tf",
      },
      items: [{ variant_id: onlyCreated(variants, "Variant").id, quantity: 1 }],
    },
  });
  const { result: options } = await listShippingOptionsForCartWorkflow(container).run({
    input: { cart_id: cart.id },
  });
  await addShippingMethodToCartWorkflow(container).run({
    input: {
      cart_id: cart.id,
      options: [{ id: onlyCreated(z.array(Choice).parse(options), "Shipping Option").id }],
    },
  });

  await createPaymentCollectionForCartWorkflow(container).run({ input: { cart_id: cart.id } });
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data: carts } = await query.graph({
    entity: "cart",
    fields: ["payment_collection.id"],
    filters: { id: cart.id },
  });
  const { result: session } = await createPaymentSessionsWorkflow(container).run({
    input: {
      payment_collection_id: carts[0]?.payment_collection?.id ?? "",
      provider_id: STRIPE_PAYMENT_PROVIDER_ID,
    },
  });
  await pay(String(session.data["id"]), key);

  const { result: order } = await completeCartWorkflow(container).run({ input: { id: cart.id } });
  await emailOf(container, order.id);

  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .info(`The Order ${order.id} is paid, and its email is on the way to ${EMAIL}.`);
}

async function pay(intentId: string, key: string): Promise<void> {
  const stripe = process.env["STRIPE_STAND_IN"] ?? "https://api.stripe.com";
  const response = await fetch(`${stripe}/v1/payment_intents/${intentId}/confirm`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: new URLSearchParams({
      payment_method: "pm_card_visa",
      return_url: "https://example.com",
    }),
  });
  if (!response.ok) {
    throw new Error(`Stripe refused the payment: ${await response.text()}`);
  }
}

/** The Medusa of `mze dev` sends the email, because `medusa exec` runs no subscribers. */
async function emailOf(container: ExecArgs["container"], orderId: string): Promise<void> {
  const notifications = container.resolve(Modules.NOTIFICATION);
  const end = Date.now() + EMAIL_PATIENCE_MS;
  while (Date.now() < end) {
    const [email] = await notifications.listNotifications({ resource_id: orderId });
    if (email?.status === "success") {
      return;
    }
    await setTimeout(200);
  }
  throw new Error(
    `The Order ${orderId} is paid, but nothing sent its email. Medusa sends it, so start \`bun run dev\` first.`,
  );
}

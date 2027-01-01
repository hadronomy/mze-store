import type { HttpTypes, MedusaContainer } from "@medusajs/framework/types";
import Medusa from "@medusajs/js-sdk";
import { ProductStatus } from "@medusajs/framework/utils";
import { createProductsWorkflow } from "@medusajs/medusa/core-flows";
import type { StoreCheckoutResponse } from "~/api/store/checkout/route";
import { allowIncomplete } from "~/catalog/publishing";
import { STRIPE_PAYMENT_PROVIDER_ID } from "~/payment/stripe";
import { onlyCreated } from "~/territory/created";
import type { SeededTerritory } from "~/territory/seed";
import { SPAIN } from "~/territory/spain";
import type { ProvinceCode } from "@mze-store/territory/spain";

export interface Address {
  readonly first_name: string;
  readonly last_name: string;
  readonly address_1: string;
  readonly city: string;
  readonly country_code: string;
  readonly postal_code: string;
  readonly province: ProvinceCode;
  readonly phone: string;
}

export const IN_TENERIFE: Address = {
  first_name: "Carmen",
  last_name: "Pérez",
  address_1: "Calle Ejemplo 12",
  city: "Santa Cruz de Tenerife",
  country_code: SPAIN,
  postal_code: "38001",
  province: "es-tf",
  phone: "+34 600 00 00 00",
};

export const IN_MADRID: Address = {
  ...IN_TENERIFE,
  address_1: "Calle Ejemplo 1",
  city: "Madrid",
  postal_code: "28001",
  province: "es-m",
};

/** A soap for 10 € without tax, so that a Cart can stand on both sides of free delivery. */
export async function createSoap(
  container: MedusaContainer,
  { salesChannelId, shippingProfileId, currency }: SeededTerritory,
  { isCounted = false } = {},
): Promise<{ readonly variantId: string }> {
  const { result } = await allowIncomplete(() =>
    createProductsWorkflow(container).run({
      input: {
        products: [
          {
            title: "Jabón de aloe vera",
            status: ProductStatus.PUBLISHED,
            shipping_profile_id: shippingProfileId,
            sales_channels: [{ id: salesChannelId }],
            options: [{ title: "Peso", values: ["100 g"] }],
            variants: [
              {
                title: "100 g",
                manage_inventory: isCounted,
                options: { Peso: "100 g" },
                prices: [{ amount: 10, currency_code: currency }],
              },
            ],
          },
        ],
      },
    }),
  );
  const { variants } = onlyCreated(result, "Product");

  return { variantId: onlyCreated(variants, "Variant").id };
}

/** What a guest does in the shop, with the client that the storefront uses. */
export function shopperOf(
  baseUrl: string,
  { regionId }: SeededTerritory,
  { variantId }: { readonly variantId: string },
  publishableKey: string,
) {
  const { client, store } = new Medusa({ baseUrl, publishableKey });

  const optionsFor = async (cartId: string) =>
    (await store.fulfillment.listCartOptions({ cart_id: cartId })).shipping_options;

  return {
    optionsFor,

    fillCart: async (address: Address, quantity = 1, email = "carmen@example.com") => {
      const { cart } = await store.cart.create({
        region_id: regionId,
        email,
        shipping_address: address,
        items: [{ variant_id: variantId, quantity }],
      });

      return cart;
    },

    moveTo: (cartId: string, address: Address) =>
      store.cart.update(cartId, { shipping_address: address }),

    /** The Invoice names somebody else, or has a tax ID. */
    billTo: (cartId: string, { taxId, ...buyer }: Address & { company?: string; taxId?: string }) =>
      store.cart.update(cartId, {
        billing_address: { ...buyer, metadata: { tax_id: taxId } },
      }),

    setQuantity: async ({ id, items }: HttpTypes.StoreCart, quantity: number) => {
      const item = onlyCreated(items ?? [], "line item");

      return (await store.cart.updateLineItem(id, item.id, { quantity })).cart;
    },

    choose: async (cartId: string, name: string) => {
      const option = onlyCreated(
        (await optionsFor(cartId)).filter((candidate) => candidate.name === name),
        `Shipping Option ${name}`,
      );

      return (await store.cart.addShippingMethod(cartId, { option_id: option.id })).cart;
    },

    /** Answers with the payment session, which has the Stripe Payment Intent in `data`. */
    startPayment: async (cartId: string) => {
      const { cart } = await store.cart.retrieve(cartId);
      const { payment_collection: collection } = await store.payment.initiatePaymentSession(cart, {
        provider_id: STRIPE_PAYMENT_PROVIDER_ID,
      });

      return onlyCreated(collection.payment_sessions ?? [], "payment session");
    },

    checkout: async () => (await client.fetch<StoreCheckoutResponse>("/store/checkout")).checkout,

    complete: (cartId: string) => store.cart.complete(cartId),
  };
}

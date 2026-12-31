import type { MedusaContainer } from "@medusajs/framework/types";
import { ProductStatus } from "@medusajs/framework/utils";
import { createProductsWorkflow } from "@medusajs/medusa/core-flows";
import { allowIncomplete } from "~/catalog/publishing";
import { onlyCreated } from "~/territory/created";
import type { SeededTerritory } from "~/territory/seed";
import { SPAIN } from "~/territory/spain";

export const IN_TENERIFE = {
  first_name: "Carmen",
  last_name: "Pérez",
  address_1: "Calle Ejemplo 12",
  city: "Santa Cruz de Tenerife",
  country_code: SPAIN,
  postal_code: "38001",
  province: "es-tf",
};

export const IN_MADRID = {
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
                manage_inventory: false,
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

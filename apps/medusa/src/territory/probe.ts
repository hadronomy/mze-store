import type { MedusaContainer } from "@medusajs/framework/types";
import { ProductStatus } from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow,
  createProductsWorkflow,
  createShippingProfilesWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows";
import { onlyCreated } from "./created";
import {
  findProductByHandle,
  findPublishableKeyByTitle,
  findShippingProfileByName,
} from "./queries";

/** The identifiers that a caller needs to read a price back. */
export type SeededProbe = {
  productId: string;
  publishableKey: string;
  shippingProfileId: string;
};

/**
 * The price of the probe Variant, in EUR and without tax.
 *
 * A round hundred gives an exact result in both regimes: 121,00 € and
 * 107,00 €. A wrong rate is therefore easy to see, and no rounding argument
 * can hide it.
 */
export const PROBE_PRICE = 100;

export const PROBE_OPTION = { title: "Size", value: "One size" };

const PROBE_PRODUCT_HANDLE = "tax-model-probe";
const SHIPPING_PROFILE_NAME = "Default";
const PUBLISHABLE_KEY_TITLE = "Storefront";
const SEEDED_BY = "seed";

/**
 * Creates the Product, the Variant, and the key that read a price back from
 * the Store API.
 *
 * CAUTION: Do not run this against a live store. The Product is published and
 * it is in the Sales Channel, so a Shopper sees it and can buy it. It exists to
 * prove the territory model, and a real catalogue replaces it.
 *
 * This is why it is not part of `seedTerritory`. That seed carries the
 * tax model, which is policy and safe anywhere. This one carries a fixture.
 */
export async function seedTerritoryProbe(
  container: MedusaContainer,
  territory: { salesChannelId: string; currency: string },
): Promise<SeededProbe> {
  const shippingProfileId = await ensureShippingProfile(container);
  const productId = await ensureProbeProduct(container, {
    salesChannelId: territory.salesChannelId,
    shippingProfileId,
    currency: territory.currency,
  });
  const publishableKey = await ensurePublishableKey(container, territory.salesChannelId);

  return { productId, publishableKey, shippingProfileId };
}

async function ensureShippingProfile(container: MedusaContainer): Promise<string> {
  const profile = await findShippingProfileByName(container, SHIPPING_PROFILE_NAME);

  if (profile) {
    return profile.id;
  }

  // Every Product needs one, and the probe is the only Product here. An
  // Operator creates the profiles a real catalogue needs, in the admin.
  const { result } = await createShippingProfilesWorkflow(container).run({
    input: { data: [{ name: SHIPPING_PROFILE_NAME, type: "default" }] },
  });

  return onlyCreated(result, "Shipping Profile").id;
}

async function ensureProbeProduct(
  container: MedusaContainer,
  productInputs: { salesChannelId: string; shippingProfileId: string; currency: string },
): Promise<string> {
  const product = await findProductByHandle(container, PROBE_PRODUCT_HANDLE);

  if (product) {
    return product.id;
  }

  const { result } = await createProductsWorkflow(container).run({
    input: {
      products: [
        {
          title: "Tax model probe",
          handle: PROBE_PRODUCT_HANDLE,
          description:
            "A stand-in the territory model is asserted against, priced at a round hundred so " +
            "the two regimes are legible at a glance.",
          // Published on purpose: an unpublished Product returns no price from
          // the Store API, and the price is the whole point of this Product.
          status: ProductStatus.PUBLISHED,
          shipping_profile_id: productInputs.shippingProfileId,
          sales_channels: [{ id: productInputs.salesChannelId }],
          options: [{ title: PROBE_OPTION.title, values: [PROBE_OPTION.value] }],
          variants: [
            {
              title: PROBE_OPTION.value,
              sku: "TAX-MODEL-PROBE",
              // Nobody sells this Variant, and stock comes from the ERP and not
              // from a seed.
              manage_inventory: false,
              options: { [PROBE_OPTION.title]: PROBE_OPTION.value },
              // Stored without tax. There is one price, and the Province
              // decides the tax that a Shopper sees on top of it.
              prices: [{ amount: PROBE_PRICE, currency_code: productInputs.currency }],
            },
          ],
        },
      ],
    },
  });

  return onlyCreated(result, "Product").id;
}

async function ensurePublishableKey(
  container: MedusaContainer,
  salesChannelId: string,
): Promise<string> {
  const existing = await findPublishableKeyByTitle(container, PUBLISHABLE_KEY_TITLE);

  // Only the id, the token, and the linked channels matter here, so the two
  // branches agree on those three and not on a whole entity. The workflow
  // returns a DTO and the query returns a model, and the two do not match.
  const key = existing
    ? {
        id: existing.id,
        token: existing.token,
        salesChannels: (existing.sales_channels ?? []).map((channel) => channel?.id),
      }
    : await createApiKeysWorkflow(container)
        .run({
          input: {
            api_keys: [
              {
                type: "publishable",
                title: PUBLISHABLE_KEY_TITLE,
                created_by: SEEDED_BY,
              },
            ],
          },
        })
        .then(({ result }) => {
          const { id, token } = onlyCreated(result, "publishable key");
          return { id, token, salesChannels: [] as Array<string | undefined> };
        });

  if (!key.salesChannels.includes(salesChannelId)) {
    await linkSalesChannelsToApiKeyWorkflow(container).run({
      input: { id: key.id, add: [salesChannelId] },
    });
  }

  return key.token;
}

import { AsyncLocalStorage } from "node:async_hooks";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, ProductStatus } from "@medusajs/framework/utils";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";

const incompleteAllowed = new AsyncLocalStorage<true>();

/**
 * Runs workflows that may leave a Published Product incomplete.
 *
 * The permission lives in the call and not in the workflow input, because an
 * Operator can send any `additional_data` over HTTP.
 */
export const allowIncomplete = <A>(run: () => Promise<A>): Promise<A> =>
  incompleteAllowed.run(true, run);

interface Candidate {
  readonly isInOdoo: boolean;
  readonly description?: string | null;
  readonly images?: ReadonlyArray<{ readonly id: string }> | null;
  readonly variants?: ReadonlyArray<{
    readonly price_set?: {
      readonly prices?: ReadonlyArray<{ readonly id: string } | null> | null;
    } | null;
  }> | null;
}

/** What every Published Product has, and how to tell. */
const NEEDS = [
  { need: "a Product in Odoo", isMet: ({ isInOdoo }) => isInOdoo },
  { need: "a description", isMet: ({ description }) => Boolean(description?.trim()) },
  { need: "an image", isMet: ({ images }) => Boolean(images?.length) },
  {
    need: "a Variant with a price",
    isMet: ({ variants }) => Boolean(variants?.some(({ price_set }) => price_set?.prices?.length)),
  },
] satisfies ReadonlyArray<{ need: string; isMet: (product: Candidate) => boolean }>;

const listed = new Intl.ListFormat("en", { type: "conjunction" });

/** Products with everything that they still need before a Shopper can buy them. */
export async function findNeeds(
  container: MedusaContainer,
  filters: { readonly id?: ReadonlyArray<string>; readonly status?: ReadonlyArray<ProductStatus> },
) {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "thumbnail",
      "description",
      "images.id",
      "variants.id",
      "variants.price_set.prices.id",
    ],
    filters: {
      ...(filters.id ? { id: [...filters.id] } : null),
      ...(filters.status ? { status: [...filters.status] } : null),
    },
  });
  if (data.length === 0) {
    return [];
  }

  const mappings = await container
    .resolve<CatalogModuleService>(CATALOG_MODULE)
    .listCatalogMappings({ medusa_id: data.map(({ id }) => id) }, { select: ["medusa_id"] });
  const inOdoo = new Set(mappings.map(({ medusa_id }) => medusa_id));

  return data.map((product) => {
    const isInOdoo = inOdoo.has(product.id);
    return {
      id: product.id,
      title: product.title,
      thumbnail: product.thumbnail ?? null,
      isInOdoo,
      missing: NEEDS.flatMap(({ need, isMet }) => (isMet({ ...product, isInOdoo }) ? [] : need)),
    };
  });
}

/** Refuses the Published ones among these Products that a Shopper could not read about, see, or buy. */
export async function refuseIncomplete(
  container: MedusaContainer,
  productIds: ReadonlyArray<string>,
): Promise<void> {
  if (incompleteAllowed.getStore()) {
    return;
  }

  const published = await findNeeds(container, {
    id: [...new Set(productIds)],
    status: [ProductStatus.PUBLISHED],
  });
  const refusals = published.flatMap(({ title, missing }) =>
    missing.length === 0 ? [] : `“${title}” needs ${listed.format(missing)}.`,
  );
  if (refusals.length > 0) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Not ready to be published. ${refusals.join(" ")}`,
    );
  }
}

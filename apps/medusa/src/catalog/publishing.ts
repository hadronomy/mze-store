import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, ProductStatus } from "@medusajs/framework/utils";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";

/**
 * Goes in the `additional_data` of a workflow that may leave a Published
 * Product incomplete. Medusa's own routes refuse a field that they do not
 * know, so nobody can send it over HTTP.
 */
export const MAY_BE_INCOMPLETE = { may_be_incomplete: true };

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

interface Written {
  readonly products: ReadonlyArray<{ readonly id: string; readonly status: string }>;
  readonly additional_data?: Partial<typeof MAY_BE_INCOMPLETE>;
}

/** Refuses a Published Product that a Shopper could not read about, see, or buy. */
export async function refuseIncomplete(
  { products, additional_data }: Written,
  { container }: { readonly container: MedusaContainer },
): Promise<void> {
  if (additional_data?.may_be_incomplete) {
    return;
  }
  const ids = products.flatMap(({ id, status }) => (status === ProductStatus.PUBLISHED ? id : []));
  if (ids.length === 0) {
    return;
  }

  const [{ data }, mappings] = await Promise.all([
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "product",
      fields: ["id", "title", "description", "images.id", "variants.price_set.prices.id"],
      filters: { id: ids },
    }),
    container
      .resolve<CatalogModuleService>(CATALOG_MODULE)
      .listCatalogMappings({ medusa_id: ids }, { select: ["medusa_id"] }),
  ]);
  const inOdoo = new Set(mappings.map(({ medusa_id }) => medusa_id));

  const refusals = data.flatMap((product) => {
    const candidate = { ...product, isInOdoo: inOdoo.has(product.id) };
    const missing = NEEDS.flatMap(({ need, isMet }) => (isMet(candidate) ? [] : need));
    return missing.length === 0 ? [] : `“${product.title}” needs ${listed.format(missing)}.`;
  });
  if (refusals.length > 0) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Not ready to be published. ${refusals.join(" ")}`,
    );
  }
}

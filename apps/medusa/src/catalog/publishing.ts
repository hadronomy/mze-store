import { AsyncLocalStorage } from "node:async_hooks";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, ProductStatus } from "@medusajs/framework/utils";
import { Content } from "@mze-store/catalog";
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
  readonly product_information?: {
    readonly supplier_brand_id?: string | null;
    readonly kind?: string | null;
    readonly content_amount?: number | null;
  } | null;
  readonly variants?: ReadonlyArray<{
    readonly options?: ReadonlyArray<{ readonly value: string } | null> | null;
    readonly price_set?: {
      readonly prices?: ReadonlyArray<{ readonly id: string } | null> | null;
    } | null;
  }> | null;
}

const choicesOf = ({ variants }: Candidate) =>
  (variants ?? []).map(({ options }) => (options ?? []).flatMap((option) => option?.value ?? []));

/** What every Published Product has, and how to tell. */
const NEEDS = [
  { need: "a Product in Odoo", isMet: ({ isInOdoo }) => isInOdoo },
  { need: "a description", isMet: ({ description }) => Boolean(description?.trim()) },
  { need: "an image", isMet: ({ images }) => Boolean(images?.length) },
  {
    need: "a Variant with a price",
    isMet: ({ variants }) => Boolean(variants?.some(({ price_set }) => price_set?.prices?.length)),
  },
  // The law asks for these three. See ADR-0048.
  {
    need: "a Supplier Brand",
    isMet: ({ product_information: facts }) => Boolean(facts?.supplier_brand_id),
  },
  { need: "a kind", isMet: ({ product_information: facts }) => Boolean(facts?.kind) },
  {
    need: "a content",
    isMet: (product) =>
      Boolean(product.product_information?.content_amount) ||
      Content.inChoices(choicesOf(product)) !== undefined,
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
      "variants.options.value",
      "product_information.supplier_brand_id",
      "product_information.kind",
      "product_information.content_amount",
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

/** What each Published one among these Products still needs. Nothing while incomplete ones are allowed. */
export async function needsOfPublished(
  container: MedusaContainer,
  productIds: ReadonlyArray<string>,
) {
  return incompleteAllowed.getStore()
    ? []
    : findNeeds(container, {
        id: [...new Set(productIds)],
        status: [ProductStatus.PUBLISHED],
      });
}

const refuse = (refusals: ReadonlyArray<string>, reason: string): void => {
  if (refusals.length > 0) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `${reason} ${refusals.join(" ")}`);
  }
};

/** Refuses the Published ones among these Products that a Shopper could not read about, see, or buy. */
export async function refuseIncomplete(
  container: MedusaContainer,
  productIds: ReadonlyArray<string>,
): Promise<void> {
  const published = await needsOfPublished(container, productIds);

  refuse(
    published.flatMap(({ title, missing }) =>
      missing.length === 0 ? [] : `“${title}” needs ${listed.format(missing)}.`,
    ),
    "Not ready to be published.",
  );
}

/**
 * Refuses to take a fact from a Published Product that had it. One that was
 * incomplete before can get its facts one by one.
 */
export async function refuseLost(
  container: MedusaContainer,
  before: Awaited<ReturnType<typeof needsOfPublished>>,
): Promise<void> {
  const missing = new Map(before.map((product) => [product.id, new Set(product.missing)]));
  const after = await needsOfPublished(container, [...missing.keys()]);

  refuse(
    after.flatMap(({ id, title, missing: now }) => {
      const lost = now.filter((need) => !missing.get(id)?.has(need));
      return lost.length === 0
        ? []
        : `“${title}” is published, so it keeps ${listed.format(lost)}.`;
    }),
    "Not saved.",
  );
}

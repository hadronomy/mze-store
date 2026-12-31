import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type { Lines } from "@mze-store/catalog";
import type { CatalogFilterQuery } from "~/api/admin/catalog/schema";
import type { LogLine } from "~/api/admin/catalog/types";

type Range = CatalogFilterQuery["imported_at"];

/** What an Operator looks for. An absent part leaves everything in. */
export interface Filter {
  readonly products?: ReadonlySet<string>;
  readonly kinds?: ReadonlySet<Lines.Kind>;
  readonly proposal?: NonNullable<LogLine["proposal"]>;
  readonly importedAt?: NonNullable<Range>;
  readonly operators?: ReadonlyArray<string>;
}

/** It asks for some changes, so an import without them is left out. */
export const wantsSomeChanges = ({ products, kinds, proposal }: Filter): boolean =>
  products !== undefined || kinds !== undefined || proposal !== undefined;

/** It asks what an import did, which says nothing about how the shop is now. */
export const isAboutImports = ({ importedAt, operators }: Filter): boolean =>
  importedAt !== undefined || operators !== undefined;

export async function readFilter(
  container: MedusaContainer,
  { kind, proposal, imported_at, operator_id, ...query }: CatalogFilterQuery,
): Promise<Filter> {
  const products = await findProducts(container, query);

  return {
    ...(products ? { products } : null),
    ...(kind ? { kinds: new Set(kind) } : null),
    ...(proposal ? { proposal } : null),
    ...(imported_at ? { importedAt: imported_at } : null),
    ...(operator_id ? { operators: operator_id } : null),
  };
}

type ProductQuery = Omit<CatalogFilterQuery, "kind" | "proposal" | "imported_at" | "operator_id">;

/** The Products that match, or `undefined` when the query is not about Products. */
async function findProducts(
  container: MedusaContainer,
  { product_id, category_id, tag_id, sales_channel_id, ...own }: ProductQuery,
): Promise<ReadonlySet<string> | undefined> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const filters = {
    ...own,
    ...(product_id ? { id: product_id } : null),
    ...(category_id ? { categories: { id: category_id } } : null),
    ...(tag_id ? { tags: { id: tag_id } } : null),
  };
  const isAboutProducts = Object.values(filters).some((value) => value !== undefined);
  if (!isAboutProducts && !sales_channel_id) {
    return undefined;
  }

  const [products, sold] = await Promise.all([
    isAboutProducts
      ? query
          .graph({ entity: "product", fields: ["id"], filters })
          .then(({ data }) => new Set(data.map(({ id }) => id)))
      : undefined,
    sales_channel_id
      ? // The Sales Channel lives in another module, so only the link between them can answer.
        query
          .graph({
            entity: "product_sales_channel",
            fields: ["product_id"],
            filters: { sales_channel_id },
          })
          .then(({ data }) => new Set(data.map(({ product_id: id }) => id)))
      : undefined,
  ]);

  return products && sold
    ? new Set([...products].filter((id) => sold.has(id)))
    : (products ?? sold);
}

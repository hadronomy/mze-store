import type { SearchTypes } from "@medusajs/framework/types";
import { defineSearchIndex, graphConsume, graphSeed, search } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Offer } from "@mze-store/catalog";
import { coverOf } from "~/catalog/images";
import { INFORMATION_SAVED, SUPPLIER_BRAND_RENAMED } from "~/modules/information/events";

/*
 * What a Shopper can search, filter and sort. A Shopper never gets the price or the stock from
 * here: both depend on the Province and on the moment, and the Store API has them.
 */

const Found = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    description: z.string().nullish(),
    handle: z.string(),
    thumbnail: z.string().nullish(),
    images: z.array(z.object({ url: z.string(), rank: z.number() })).nullish(),
    status: z.string(),
    created_at: z.coerce.date(),
    sales_channels: z.array(z.object({ id: z.string() }).nullable()).nullish(),
    categories: z.array(z.object({ id: z.string(), name: z.string() }).nullable()).nullish(),
    options: z
      .array(
        z.object({ title: z.string(), values: z.array(z.object({ value: z.string() })).nullish() }),
      )
      .nullish(),
    product_information: z
      .object({
        kind: z.string().nullable(),
        latin_name: z.string().nullable(),
        is_first: z.boolean(),
        supplier_brand: z.object({ name: z.string() }).nullish(),
      })
      .nullish(),
  }),
);

const source = {
  fields: [
    "id",
    "title",
    "description",
    "handle",
    "thumbnail",
    "images.url",
    "images.rank",
    "status",
    "created_at",
    "sales_channels.id",
    "categories.id",
    "categories.name",
    "options.title",
    "options.values.value",
    "product_information.kind",
    "product_information.latin_name",
    "product_information.is_first",
    "product_information.supplier_brand.name",
  ],
  transform: (products: z.input<typeof Found>) =>
    Found.parse(products).map(({ product_information: facts, ...product }) => {
      const categories = (product.categories ?? []).flatMap((category) => category ?? []);

      return {
        id: product.id,
        title: product.title,
        description: product.description ?? undefined,
        handle: product.handle,
        thumbnail: coverOf(product),
        status: product.status,
        sales_channel_ids: (product.sales_channels ?? []).flatMap((channel) => channel?.id ?? []),
        created_at: product.created_at,
        category_ids: categories.map(({ id }) => id),
        categories: categories.map(({ name }) => name),
        choices: (product.options ?? []).flatMap(({ values }) =>
          (values ?? []).flatMap(({ value }) => (Offer.isOnlyForm(value) ? [] : [value])),
        ),
        supplier_brand: facts?.supplier_brand?.name,
        kind: facts?.kind ?? undefined,
        latin_name: facts?.latin_name ?? undefined,
        is_first: facts?.is_first ?? false,
      };
    }),
};

const CATEGORY_UPDATED = "product-category.updated";

const Named = z.object({ id: z.union([z.string(), z.array(z.string())]) });

/** The Products that an event changes for a Shopper who searches. */
const productsOf = async (
  { name, data }: { readonly name: string; readonly data: z.input<typeof Named> },
  { container: { query } }: SearchTypes.SearchIngestionContext,
): Promise<Array<string>> => {
  const ids = [Named.parse(data).id].flat();
  if (name === CATEGORY_UPDATED) {
    const { data: categories } = await query.graph({
      entity: "product_category",
      fields: ["products.id"],
      filters: { id: ids },
    });
    return categories.flatMap(({ products }) =>
      (products ?? []).flatMap((product) => product?.id ?? []),
    );
  }
  if (name === SUPPLIER_BRAND_RENAMED) {
    const { data: records } = await query.graph({
      entity: "product_information",
      fields: ["product_id"],
      filters: { supplier_brand_id: ids },
    });
    return records.map(({ product_id: id }) => id);
  }
  return ids;
};

export const productIndex = defineSearchIndex({
  name: "product",
  entity: "product",
  fields: search.define({
    id: search.keyword().filterable(),
    title: search.text().searchable({ weight: 3 }).sortable(),
    description: search.text().searchable().retrievable(false),
    handle: search.keyword(),
    thumbnail: search.keyword(),
    // By these two names, Medusa shows a Shopper only what is published in their Sales Channel.
    status: search.keyword().filterable().retrievable(false),
    sales_channel_ids: search.keyword().array().filterable().retrievable(false),
    created_at: search.date().sortable(),
    category_ids: search.keyword().array().filterable().facetable(),
    categories: search.keyword().array().searchable().retrievable(false),
    choices: search.keyword().array().searchable({ weight: 2 }).retrievable(false),
    supplier_brand: search.keyword().searchable({ weight: 2 }).filterable().facetable(),
    kind: search.keyword().filterable().facetable(),
    latin_name: search.text().searchable({ weight: 2 }),
    is_first: search.boolean().sortable(),
  }),
  settings: { typo_tolerance: { enabled: true } },
  events: [
    "product.created",
    "product.updated",
    "product.deleted",
    CATEGORY_UPDATED,
    INFORMATION_SAVED,
    SUPPLIER_BRAND_RENAMED,
  ],
  consume: graphConsume({ ...source, resolve_ids: productsOf }),
  seed: graphSeed(source),
});

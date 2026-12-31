import { useDataTable } from "@medusajs/ui";
import type {
  DataTableDateComparisonOperator,
  DataTableFilter,
  UseDataTableReturn,
} from "@medusajs/ui";
import { z } from "@medusajs/framework/zod";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { KIND } from "../components/catalog/change-lines";
import { sdk } from "./client";

const Range = z.object({ $gte: z.string().optional(), $lte: z.string().optional() });
/** `null` or an empty list is a filter that the Operator just added, and still has to fill in. */
const FilterValue = z.union([z.string(), z.array(z.string()), Range, z.null()]);
type FilterValue = z.infer<typeof FilterValue>;

/** What the page asks the server for. An empty one asks for everything. */
export type CatalogQuery = Readonly<Record<string, FilterValue>>;

export interface CatalogFilters {
  readonly query: CatalogQuery;
  readonly isActive: boolean;
  readonly q: string;
  readonly search: (q: string) => void;
  readonly clear: () => void;
  /** For the filter menu and the pills of Medusa UI. */
  readonly table: UseDataTableReturn<never>;
}

const everything = { limit: 1000 };

const choices = queryOptions({
  queryKey: ["catalog-choices"],
  queryFn: async () => {
    const [categories, collections, types, tags, channels, users] = await Promise.all([
      sdk.admin.productCategory.list({ ...everything, fields: "id,name" }),
      sdk.admin.productCollection.list({ ...everything, fields: "id,title" }),
      sdk.admin.productType.list({ ...everything, fields: "id,value" }),
      sdk.admin.productTag.list({ ...everything, fields: "id,value" }),
      sdk.admin.salesChannel.list({ ...everything, fields: "id,name" }),
      sdk.admin.user.list({ ...everything, fields: "id,first_name,email" }),
    ]);

    return {
      category: categories.product_categories.map(({ id, name }) => ({ value: id, label: name })),
      collection: collections.collections.map(({ id, title }) => ({ value: id, label: title })),
      type: types.product_types.map(({ id, value }) => ({ value: id, label: value })),
      tag: tags.product_tags.map(({ id, value }) => ({ value: id, label: value })),
      channel: channels.sales_channels.map(({ id, name }) => ({ value: id, label: name })),
      operator: users.users.map(({ id, first_name: name, email }) => ({
        value: id,
        label: name || email,
      })),
    };
  },
  staleTime: 5 * 60 * 1000,
});

/** Up to here an eye is quicker than a search. */
const FEW = 10;

const anyOf = (
  id: string,
  label: string,
  options: ReadonlyArray<{ value: string; label: string }> = [],
): ReadonlyArray<DataTableFilter> =>
  options.length === 0
    ? []
    : [
        {
          id,
          label,
          type: "multiselect",
          options: [...options],
          searchable: options.length > FEW,
        },
      ];

const daysAgo = (days: number): DataTableDateComparisonOperator => {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - days);

  return { $gte: day.toISOString() };
};

const between = (id: string, label: string): DataTableFilter => ({
  id,
  label,
  type: "date",
  options: [
    { label: "Today", value: daysAgo(0) },
    { label: "Last 7 days", value: daysAgo(7) },
    { label: "Last 30 days", value: daysAgo(30) },
    { label: "Last 90 days", value: daysAgo(90) },
    { label: "Last 12 months", value: daysAgo(365) },
  ],
});

const STATUS = {
  draft: "Draft",
  proposed: "Proposed",
  published: "Published",
  rejected: "Rejected",
};
const labelled = (labels: Readonly<Record<string, string>>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

/** First what changed, then the Product, with the filters of Medusa's own Product list. */
function useFilterList(): ReadonlyArray<DataTableFilter> {
  const { data } = useQuery(choices);

  return useMemo(
    () => [
      ...anyOf("kind", "Change", labelled(KIND)),
      {
        id: "proposal",
        label: "Approval",
        type: "radio",
        options: [
          { value: "waits", label: "Waits" },
          { value: "approved", label: "Approved" },
        ],
      },
      between("imported_at", "Imported"),
      ...anyOf("operator_id", "Operator", data?.operator),
      ...anyOf("status", "Status", labelled(STATUS)),
      ...anyOf("category_id", "Category", data?.category),
      ...anyOf("collection_id", "Collection", data?.collection),
      ...anyOf("type_id", "Type", data?.type),
      ...anyOf("tag_id", "Tag", data?.tag),
      ...anyOf("sales_channel_id", "Sales Channel", data?.channel),
      between("created_at", "Created"),
      between("updated_at", "Updated"),
    ],
    [data],
  );
}

/** The search and the filters of the Catalog page. They live in the address, so a page can link to a result. */
export function useCatalogFilters(): CatalogFilters {
  const [params, setParams] = useSearchParams();
  const filters = useFilterList();
  const q = params.get("q") ?? "";
  const state = useMemo(
    (): Record<string, FilterValue> =>
      Object.fromEntries(
        [...params].flatMap(([id, value]) => (id === "q" ? [] : [[id, parse(value)]])),
      ),
    [params],
  );

  const change = useCallback(
    (update: (next: URLSearchParams) => void) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          update(next);

          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const query = useMemo(
    () => ({
      ...Object.fromEntries(Object.entries(state).filter(([, value]) => !isEmpty(value))),
      ...(q.trim() ? { q: q.trim() } : null),
    }),
    [state, q],
  );
  const known = new Set(filters.map(({ id }) => id));

  return {
    query,
    isActive: Object.keys(query).length > 0,
    q,
    search: useCallback(
      (text) => change((address) => (text ? address.set("q", text) : address.delete("q"))),
      [change],
    ),
    clear: () => setParams({}, { replace: true }),
    table: useDataTable<never>({
      data: [],
      columns: [],
      filters: [...filters],
      filtering: {
        // A pill can only show a filter whose choices are here.
        state: Object.fromEntries(Object.entries(state).filter(([id]) => known.has(id))),
        onFilteringChange: (next) =>
          change((address) => {
            for (const id of known) {
              address.delete(id);
            }
            for (const [id, value] of Object.entries(next)) {
              address.set(id, JSON.stringify(throughTheLastDay(FilterValue.parse(value ?? null))));
            }
          }),
      },
    }),
  };
}

/** A person can edit the address, so it can hold anything. */
const parse = (text: string): FilterValue => {
  try {
    return FilterValue.parse(JSON.parse(text));
  } catch {
    return null;
  }
};

const isEmpty = (value: FilterValue) =>
  value === null || value === "" || Object.keys(value).length === 0;

/** The date picker gives the start of a day, and “until May 4” includes May 4. */
const throughTheLastDay = (value: FilterValue): FilterValue => {
  const { success, data } = Range.required({ $lte: true }).safeParse(value);
  if (!success) {
    return value;
  }
  const day = new Date(data.$lte);
  day.setHours(23, 59, 59, 999);

  return { ...data, $lte: day.toISOString() };
};

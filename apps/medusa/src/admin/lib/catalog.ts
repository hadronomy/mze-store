import { toast } from "@medusajs/ui";
import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useIsFetching,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";
import type {
  CatalogProductResponse,
  LatestImport,
  LatestImportResponse,
  LogEntry,
  LogResponse,
  OdooProductRoles,
  OverviewResponse,
  PreviewResponse,
  StartedImportResponse,
} from "../../api/admin/catalog/types";
import type { CatalogQuery } from "./catalog-filters";
import { sdk } from "./client";

const CATALOG = "/admin/catalog";
const PAGE_SIZE = 10;

/** What an Operator agrees with: a price as it was on the page, where `null` means no price, or a Product that leaves. */
export type Approval =
  | { readonly variant_id: string; readonly price: number | null }
  | { readonly product_id: string };

/** The Variant or the Product that an approval is about. */
export const subjectOf = (approval: Approval): string =>
  "variant_id" in approval ? approval.variant_id : approval.product_id;

const latestImport = queryOptions({
  queryKey: ["catalog", "latest"],
  queryFn: ({ signal }) =>
    sdk.client.fetch<LatestImportResponse>(`${CATALOG}/imports/latest`, { signal }),
  // The shop follows Odoo with nobody's help, so an open page looks for new imports too.
  refetchInterval: ({ state }) =>
    state.data?.catalog_import?.state === "running" ? 1000 : 30 * 1000,
});

/**
 * Which state of the catalog a page shows. It is a part of every key below, so
 * an import that ends brings new data to each of them, also when another
 * Operator started it.
 */
type Version = string | undefined;

export const overview = (version: Version, query: CatalogQuery) =>
  queryOptions({
    queryKey: ["catalog", "overview", query, version],
    queryFn: ({ signal }) => sdk.client.fetch<OverviewResponse>(CATALOG, { query, signal }),
    enabled: version !== undefined,
    placeholderData: keepPreviousData,
  });

export const catalogProduct = (version: Version, id: string, updatedAt: string | null) =>
  queryOptions({
    queryKey: ["catalog", "product", id, updatedAt, version],
    queryFn: ({ signal }) =>
      sdk.client.fetch<CatalogProductResponse>(`${CATALOG}/products/${id}`, { signal }),
    enabled: version !== undefined,
    placeholderData: keepPreviousData,
  });

export const latestChangesOf = (version: Version, id: string) =>
  queryOptions({
    queryKey: ["catalog", "changes", id, version],
    queryFn: ({ signal }) =>
      sdk.client.fetch<LogResponse>(`${CATALOG}/imports`, {
        query: { product_id: id, limit: 3 },
        signal,
      }),
    enabled: version !== undefined,
    placeholderData: keepPreviousData,
  });

export const log = (version: Version, query: CatalogQuery) =>
  infiniteQueryOptions({
    queryKey: ["catalog", "log", query, version],
    queryFn: ({ pageParam, signal }) =>
      sdk.client.fetch<LogResponse>(`${CATALOG}/imports`, {
        query: { ...query, limit: PAGE_SIZE, offset: pageParam },
        signal,
      }),
    initialPageParam: 0,
    getNextPageParam: ({ next_offset }) => next_offset,
    enabled: version !== undefined,
    placeholderData: keepPreviousData,
  });

/** One import with every Product that matches, for the log that shows only the first ones. */
export const completeEntry = (version: Version, id: string, query: CatalogQuery) =>
  queryOptions({
    queryKey: ["catalog", "import", id, query, version],
    queryFn: ({ signal }) =>
      sdk.client.fetch<{ catalog_import: LogEntry }>(`${CATALOG}/imports/${id}`, {
        query,
        signal,
      }),
    placeholderData: keepPreviousData,
  });

export const usePreview = () =>
  useMutation({
    mutationFn: () => sdk.client.fetch<PreviewResponse>(`${CATALOG}/preview`),
    onError: showError,
  });

export interface CatalogImports {
  readonly latest: LatestImport | null | undefined;
  readonly version: Version;
  readonly error: Error | null;
  /** An Operator waits for an import. An automatic one blocks nobody. */
  readonly isBusy: boolean;
  /** The import that this page started. */
  readonly startedId: string | undefined;
  readonly isApproving: (id: string) => boolean;
  /** This page approved it, and the import that does it ended well. */
  readonly isApproved: (id: string) => boolean;
  readonly start: () => void;
  readonly approve: (approvals: ReadonlyArray<Approval>) => void;
  readonly undo: (importId: string) => void;
  /** Saves the Attribute Roles of some Odoo Products, and imports them by these. */
  readonly decide: (decisions: ReadonlyArray<Omit<OdooProductRoles, "facts">>) => void;
}

interface Request {
  readonly path: string;
  readonly body?: {
    readonly approve?: ReadonlyArray<Approval>;
    readonly decisions?: ReadonlyArray<Omit<OdooProductRoles, "facts">>;
  };
}

/** The import that runs or ran last, and everything that starts one. */
export function useCatalogImports(): CatalogImports {
  const client = useQueryClient();
  const { data, error } = useQuery(latestImport);
  const latest = data?.catalog_import;
  const isRefreshing = useIsFetching({ queryKey: ["catalog"] }) > 0;

  const run = useMutation({
    mutationFn: ({ path, body = {} }: Request) =>
      sdk.client.fetch<StartedImportResponse>(`${CATALOG}${path}`, { method: "POST", body }),
    // The buttons stay busy until the page knows about the new import.
    onSuccess: () => client.invalidateQueries({ queryKey: latestImport.queryKey }),
    onError: showError,
  });
  const startedId = run.data?.catalog_import.id;
  const isBusy = run.isPending || (latest?.state === "running" && !latest.is_automatic);
  const ended = latest && latest.id === startedId && latest.state !== "running" ? latest : null;

  useEffect(() => {
    if (!ended) {
      return;
    }
    if (ended.error !== null) {
      toast.error(ended.error);
    }
    void client.invalidateQueries({ queryKey: ["products"] });
  }, [client, ended]);

  const isAsked = (id: string) =>
    (run.variables?.body?.approve ?? []).some((approval) => subjectOf(approval) === id);

  return {
    latest,
    version: latest === undefined ? undefined : `${latest?.id} ${latest?.state}`,
    error,
    isBusy,
    startedId,
    // Until the page has the new data, or “Approve” would come back for a moment.
    isApproving: (id) => (isBusy || isRefreshing) && isAsked(id),
    isApproved: (id) => ended?.state === "done" && isAsked(id),
    start: () => run.mutate({ path: "/imports" }),
    approve: (approve) => run.mutate({ path: "/imports", body: { approve } }),
    undo: (importId) => run.mutate({ path: `/imports/${importId}/undo` }),
    decide: (decisions) => run.mutate({ path: "/roles", body: { decisions } }),
  };
}

export function usePublish() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (ids: ReadonlyArray<string>) =>
      sdk.client.fetch("/admin/catalog/publishing", {
        method: "POST",
        body: { product_ids: ids },
      }),
    onSuccess: (_, ids) => {
      toast.success(
        ids.length === 1 ? "1 Product is published" : `${ids.length} Products are published`,
      );

      return Promise.all([
        client.invalidateQueries({ queryKey: ["catalog"] }),
        client.invalidateQueries({ queryKey: ["products"] }),
      ]);
    },
    onError: showError,
  });
}

const showError = (error: Error) => toast.error(error.message);

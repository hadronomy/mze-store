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
  OverviewResponse,
  PreviewResponse,
  StartedImportResponse,
} from "../../api/admin/catalog/types";
import type { CatalogQuery } from "./catalog-filters";
import { sdk } from "./client";

const CATALOG = "/admin/catalog";
const PAGE_SIZE = 10;

export interface Approval {
  readonly variant_id: string;
  /** The price that the Operator saw. `null` means no price. */
  readonly price: number | null;
}

const latestImport = queryOptions({
  queryKey: ["catalog", "latest"],
  queryFn: ({ signal }) =>
    sdk.client.fetch<LatestImportResponse>(`${CATALOG}/imports/latest`, { signal }),
  refetchInterval: ({ state }) => (state.data?.catalog_import?.state === "running" ? 1000 : false),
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
  readonly isBusy: boolean;
  /** The import that this page started. */
  readonly startedId: string | undefined;
  readonly isApproving: (variantId: string) => boolean;
  /** This page approved it, and the import that uses the price ended well. */
  readonly isApproved: (variantId: string) => boolean;
  readonly start: () => void;
  readonly approve: (approvals: ReadonlyArray<Approval>) => void;
  readonly undo: (importId: string) => void;
}

/** The import that runs or ran last, and everything that starts one. */
export function useCatalogImports(): CatalogImports {
  const client = useQueryClient();
  const { data, error } = useQuery(latestImport);
  const latest = data?.catalog_import;
  const isRefreshing = useIsFetching({ queryKey: ["catalog"] }) > 0;

  const run = useMutation({
    mutationFn: ({ path, approve }: { path: string; approve?: ReadonlyArray<Approval> }) =>
      sdk.client.fetch<StartedImportResponse>(`${CATALOG}/imports${path}`, {
        method: "POST",
        body: approve ? { approve } : {},
      }),
    // The buttons stay busy until the page knows about the new import.
    onSuccess: () => client.invalidateQueries({ queryKey: latestImport.queryKey }),
    onError: showError,
  });
  const startedId = run.data?.catalog_import.id;
  const isBusy = run.isPending || latest?.state === "running";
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

  const isAsked = (variantId: string) =>
    (run.variables?.approve ?? []).some(({ variant_id }) => variant_id === variantId);

  return {
    latest,
    version: latest === undefined ? undefined : `${latest?.id} ${latest?.state}`,
    error,
    isBusy,
    startedId,
    // Until the page has the new data, or “Approve” would come back for a moment.
    isApproving: (variantId) => (isBusy || isRefreshing) && isAsked(variantId),
    isApproved: (variantId) => ended?.state === "done" && isAsked(variantId),
    start: () => run.mutate({ path: "" }),
    approve: (approve) => run.mutate({ path: "", approve }),
    undo: (importId) => run.mutate({ path: `/${importId}/undo` }),
  };
}

export function usePublish() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (ids: ReadonlyArray<string>) =>
      sdk.admin.product.batch({ update: ids.map((id) => ({ id, status: "published" })) }),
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

import { toast } from "@medusajs/ui";
import type { Kind } from "@mze-store/catalog/content";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  ProductInformation,
  SupplierBrandDetails,
  SupplierBrandsResponse,
} from "../../api/admin/catalog/types";
import { sdk } from "./client";

export type Field = ProductInformation["own"][number];

export const KIND_NAMES = {
  cosmetic: "Cosmetic",
  food: "Food",
  supplement: "Supplement",
  other: "Other",
} as const satisfies Record<Kind, string>;

/** What an Operator decides about one Product. An absent field stays as it is. */
export type Edit = { readonly id: string; readonly title?: string } & Partial<
  Pick<ProductInformation, "kind" | "latin_name" | "content"> & {
    readonly supplier_brand_id: string | null;
    readonly use_odoo: ReadonlyArray<Field>;
    readonly keep_own: ReadonlyArray<Field>;
  }
>;

const BRANDS = "/admin/supplier-brands";

export const supplierBrands = queryOptions({
  queryKey: ["supplier-brands"],
  queryFn: ({ signal }) => sdk.client.fetch<SupplierBrandsResponse>(BRANDS, { signal }),
  select: ({ supplier_brands: brands }) => brands,
});

/** Saves decisions about Products. The button stays busy until the page has the new values. */
export function useEditInformation(onSaved?: () => void) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (products: ReadonlyArray<Edit>) =>
      sdk.client.fetch("/admin/catalog/information", { method: "POST", body: { products } }),
    onSuccess: async () => {
      await Promise.all(
        ["catalog", "products", "supplier-brands"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
      onSaved?.();
    },
    onError: showError,
  });
}

export type Maker = Omit<SupplierBrandDetails, "id" | "name" | "product_count">;

export function useSaveMaker(id: string, onSaved: () => void) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (maker: Maker) =>
      sdk.client.fetch(`${BRANDS}/${id}`, { method: "POST", body: maker }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: supplierBrands.queryKey });
      onSaved();
    },
    onError: showError,
  });
}

const showError = (error: Error) => toast.error(error.message);

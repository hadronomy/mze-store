import { toast } from "@medusajs/ui";
import { format } from "@mze-store/catalog/content";
import type { Content, Kind } from "@mze-store/catalog/content";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  ProductInformation,
  SupplierBrandDetails,
  SupplierBrandsResponse,
} from "../../api/admin/catalog/types";
import { Order } from "effect";
import { sdk } from "./client";

export type Field = ProductInformation["own"][number];

export const KIND_NAMES = {
  cosmetic: "Cosmetic",
  food: "Food",
  supplement: "Supplement",
  other: "Other",
} as const satisfies Record<Kind, string>;

const byAmount = Order.mapInput(Order.Number, ({ amount }: Content) => amount);

/** The contents that a Shopper can choose: “50 ml, 200 ml”. */
export const inWords = (contents: ReadonlyArray<Content>): string =>
  [...new Set(contents.toSorted(byAmount).map(format))].join(", ");

/** What an Operator decides about one Product. An absent field stays as it is. */
export type Edit = { readonly id: string; readonly title?: string } & Partial<
  Pick<ProductInformation, "kind" | "latin_name" | "content" | "is_first"> & {
    readonly snippet_title: string;
    readonly snippet_text: string;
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

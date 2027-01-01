import { toast } from "@medusajs/ui";
import { format, Kind, parse } from "@mze-store/catalog/content";
import type { Content } from "@mze-store/catalog/content";
import {
  keepPreviousData,
  queryOptions,
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Order, Struct } from "effect";
import { useCallback, useRef } from "react";
import type { SheetProduct, SheetResponse, SupplierBrandName } from "../../api/admin/catalog/types";
import { sdk } from "./client";
import { KIND_NAMES } from "./information";
import type { Edit } from "./information";
import { bare } from "./text";

/** What an Operator can write in a row. `null` empties a cell, and then the value of Odoo comes back. */
interface Values {
  readonly title: string | null;
  readonly supplier_brand: SupplierBrandName | null;
  readonly kind: Kind | null;
  readonly latin_name: string | null;
  readonly content: Content | null;
}
export type Column = keyof Values;
export const COLUMNS = [
  "title",
  "supplier_brand",
  "kind",
  "latin_name",
  "content",
] as const satisfies ReadonlyArray<Column>;

export type Patch = { readonly id: string } & Partial<Values>;

/** How a cell looks, and so who gave its value. */
export type CellState = "odoo" | "own" | "hint" | "needed" | "empty";

export interface Cell {
  readonly state: CellState;
  readonly text: string;
  /** What Odoo says now, when an Operator did not look at it yet. */
  readonly news?: string | undefined;
}

const textIn = (product: SheetProduct, column: Column): string => {
  switch (column) {
    case "title":
      return product.title;
    case "supplier_brand":
      return product.supplier_brand?.name ?? "";
    case "kind":
      return product.kind ? KIND_NAMES[product.kind] : "";
    case "latin_name":
      return product.latin_name ?? "";
    case "content":
      return product.content ? format(product.content) : "";
  }
};

type Hints = Partial<Pick<Values, "supplier_brand" | "kind" | "content">>;

/** The suggestions for the cells that are still empty. */
export const hintsOf = (product: SheetProduct): Hints => {
  const { hints, own, choice_contents: contents } = product;
  return {
    // An Operator can say that a Product has no Supplier Brand.
    ...(!product.supplier_brand &&
      !own.includes("supplierBrand") &&
      hints.supplier_brand && { supplier_brand: hints.supplier_brand }),
    ...(!product.kind && hints.kind && { kind: hints.kind }),
    ...(!product.content && contents.length === 0 && hints.content && { content: hints.content }),
  };
};

/** The suggestion for one cell, as a change of it. */
export const hintFor = (product: SheetProduct, column: Column): Partial<Values> | undefined => {
  const hints: Partial<Values> = hintsOf(product);
  return hints[column] ? { [column]: hints[column] } : undefined;
};

const isFromOdoo = ({ odoo, own, supplier_brand: brand }: SheetProduct, column: Column) =>
  odoo !== null &&
  ((column === "title" && !own.includes("title")) ||
    (column === "supplier_brand" && brand !== null && !own.includes("supplierBrand")));

/** Everything that the Product needs before a Shopper can buy it, and that this sheet can give. */
export const isComplete = (product: SheetProduct): boolean =>
  product.supplier_brand !== null &&
  product.kind !== null &&
  (product.content !== null || product.choice_contents.length > 0);

const byAmount = Order.mapInput(Order.Number, ({ amount }: Content) => amount);

export const cellOf = (product: SheetProduct, column: Column): Cell => {
  const text = textIn(product, column);
  if (text !== "") {
    return {
      state: isFromOdoo(product, column) ? "odoo" : "own",
      text,
      news: column === "title" && product.news.includes("title") ? product.odoo?.title : undefined,
    };
  }
  const hint = textIn({ ...product, ...hintsOf(product) }, column);
  if (hint !== "") {
    return { state: "hint", text: hint };
  }
  if (column === "content" && product.choice_contents.length > 0) {
    return {
      state: "odoo",
      text: [...new Set(product.choice_contents.toSorted(byAmount).map(format))].join(", "),
    };
  }
  return column === "latin_name"
    ? { state: "empty", text: "Empty" }
    : { state: "needed", text: column === "content" ? "Write" : "Choose" };
};

/** Reads what an Operator typed or pasted. Nothing when it is not a value of this column. */
export const readCell = (
  column: Column,
  typed: string,
  brands: ReadonlyArray<SupplierBrandName>,
): Partial<Values> | undefined => {
  const text = typed.trim();
  if (text === "") {
    return { [column]: null };
  }
  switch (column) {
    case "title":
      return { title: text };
    case "latin_name":
      return { latin_name: text };
    case "supplier_brand": {
      const brand = brands.find(({ name }) => bare(name) === bare(text));
      return brand && { supplier_brand: { id: brand.id, name: brand.name } };
    }
    case "kind": {
      const kind = Kind.literals.find((literal) => bare(KIND_NAMES[literal]) === bare(text));
      return kind && { kind };
    }
    case "content": {
      const content = parse(text);
      return content && { content };
    }
  }
};

/** The cells that a pasted text fills, from one cell to the right and down. */
export const readPaste = (
  text: string,
  products: ReadonlyArray<SheetProduct>,
  from: { readonly row: number; readonly column: number },
  brands: ReadonlyArray<SupplierBrandName>,
) => {
  const lines = text.replace(/\r?\n$/u, "").split(/\r?\n/u);
  const unreadable: Array<string> = [];
  const patches = lines.flatMap((line, index) => {
    const product = products[from.row + index];
    if (!product) {
      return [];
    }
    const patch: Patch = { id: product.id };
    for (const [offset, typed] of line.split("\t").entries()) {
      const column = COLUMNS[from.column + offset];
      const value = column && readCell(column, typed, brands);
      if (column && !value) {
        unreadable.push(typed.trim());
      }
      Object.assign(patch, value);
    }

    return Object.keys(patch).length > 1 ? [patch] : [];
  });

  return { patches, unreadable };
};

/** The row as it is after the change, before the server answers. */
const applied = (product: SheetProduct, { id: _id, ...values }: Patch): SheetProduct => {
  const { odoo, own } = product;
  const next = { ...product, ...values };
  const title = next.title ?? odoo?.title ?? product.title;
  const brand =
    values.supplier_brand === null ? (odoo?.supplier_brand ?? null) : next.supplier_brand;

  return {
    ...next,
    title,
    supplier_brand: brand,
    own: [
      ...own.filter((field) => field !== "title" && field !== "supplierBrand"),
      ...(title === odoo?.title ? [] : (["title"] as const)),
      ...(brand?.id === odoo?.supplier_brand?.id ? [] : (["supplierBrand"] as const)),
    ],
    news: product.news.filter((field) => !(field === "title" && "title" in values)),
  };
};

/** What takes a patch back. A value that follows Odoo does so again. */
const inverse = (product: SheetProduct, patch: Patch): Patch => {
  const before: Values = {
    title: isFromOdoo(product, "title") ? null : product.title,
    supplier_brand: isFromOdoo(product, "supplier_brand") ? null : product.supplier_brand,
    ...Struct.pick(product, ["kind", "latin_name", "content"]),
  };
  return {
    id: product.id,
    ...Struct.pick(
      before,
      COLUMNS.filter((column) => column in patch),
    ),
  };
};

const editOf = ({ id, title, supplier_brand: brand, ...facts }: Patch): Edit => ({
  id,
  ...facts,
  ...(title && { title }),
  ...(brand && { supplier_brand_id: brand.id }),
  use_odoo: [
    ...(title === null ? (["title"] as const) : []),
    ...(brand === null ? (["supplierBrand"] as const) : []),
  ],
});

const INFORMATION = "/admin/catalog/information";
const KEY = ["catalog", "sheet"] as const;

export const sheet = (version: string | undefined) =>
  queryOptions({
    queryKey: [...KEY, version],
    queryFn: ({ signal }) => sdk.client.fetch<SheetResponse>(INFORMATION, { signal }),
    enabled: version !== undefined,
    placeholderData: keepPreviousData,
  });

/** Saves cells. The sheet shows them at once, and the requests go one after the other. */
export function useSheetEdit() {
  const client = useQueryClient();
  const history = useRef<Array<ReadonlyArray<Patch>>>([]);
  const isSaving = useIsMutating({ mutationKey: KEY }) > 0;

  const { mutate } = useMutation({
    mutationKey: KEY,
    scope: { id: "sheet" },
    mutationFn: (patches: ReadonlyArray<Patch>) =>
      sdk.client.fetch(INFORMATION, { method: "POST", body: { products: patches.map(editOf) } }),
    onMutate: async (patches) => {
      await client.cancelQueries({ queryKey: KEY });
      const changes = new Map(patches.map((patch) => [patch.id, patch]));
      client.setQueriesData<SheetResponse>(
        { queryKey: KEY },
        (data) =>
          data && {
            ...data,
            products: data.products.map((product) => {
              const patch = changes.get(product.id);
              return patch ? applied(product, patch) : product;
            }),
          },
      );
    },
    onError: (error) => toast.error(error.message),
    // While more cells wait, the answer of the server is older than the sheet.
    onSettled: () =>
      client.isMutating({ mutationKey: KEY }) === 1
        ? Promise.all(
            [["catalog"], ["products"], ["supplier-brands"]].map((queryKey) =>
              client.invalidateQueries({ queryKey }),
            ),
          )
        : undefined,
  });

  const takeBack = useCallback(
    (change: ReadonlyArray<Patch> | undefined) => {
      if (change && history.current.includes(change)) {
        history.current = history.current.filter((other) => other !== change);
        mutate(change);
      }
    },
    [mutate],
  );
  /** Returns what takes this one change back, also after later ones. */
  const edit = useCallback(
    (products: ReadonlyArray<SheetProduct>, patches: ReadonlyArray<Patch>) => {
      const byId = new Map(products.map((product) => [product.id, product]));
      const change = patches.flatMap((patch) => {
        const product = byId.get(patch.id);
        return product ? [inverse(product, patch)] : [];
      });
      history.current.push(change);
      mutate(patches);

      return () => takeBack(change);
    },
    [mutate, takeBack],
  );
  const undo = useCallback(() => takeBack(history.current.at(-1)), [takeBack]);

  return { edit, undo, isSaving };
}

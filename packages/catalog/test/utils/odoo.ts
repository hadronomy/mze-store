import { decodeCatalogBatch } from "@mze-store/odoo-bridge";
import type { CatalogBatchEncoded, CatalogItem } from "@mze-store/odoo-bridge";
import type { Decision } from "~/roles";

type Item = CatalogBatchEncoded["items"][number];
const WRITTEN_AT = "2026-08-08T11:40:28Z";
const keyOf = (group: string, id: number) =>
  `00000000-0000-4000-${group}-${String(id).padStart(12, "0")}`;

export const brandKey = (id: number) => keyOf("a000", id);

/** What a test says about a Variant. `values` lists its attribute values, such as `{ Size: "250 ml" }`. */
export interface VariantSketch {
  readonly id: number;
  readonly sku?: string | null;
  readonly barcode?: string | null;
  readonly image?: string | null;
  readonly price?: string;
  readonly sold?: boolean;
  readonly values?: Readonly<Record<string, string>>;
}
export interface ProductSketch {
  readonly id: number;
  readonly name?: string;
  readonly description?: string;
  /** Which `brandKey` it has. */
  readonly brand?: number;
  readonly image?: string | null;
  readonly sold?: boolean;
  /** Value to its colour. */
  readonly colors?: Readonly<Record<string, string>>;
  readonly taxes?: Item["template"]["taxes"];
  readonly positionTaxes?: Item["template"]["position_taxes"];
  readonly variants: readonly [VariantSketch, ...Array<VariantSketch>];
}

/** The general Canary Islands rate, already inside the price. */
export const IGIC: Item["template"]["taxes"][number] = {
  amount: "7.0000",
  amount_type: "percent",
  id: 1,
  include_base_amount: false,
  is_base_affected: true,
  name: "IGIC 7%",
  parent_tax_id: null,
  price_included: true,
  sequence: 1,
};

export const EMPTY_BATCH: CatalogBatchEncoded = {
  contract_version: "mze.odoo.catalog.v3",
  delivery_taxes: [],
  fiscal_positions: [],
  items: [],
  next_cursor: null,
  price_list: { currency: "EUR", id: 1, name: "Public" },
  priced_at: WRITTEN_AT,
  supplier_brands: [],
};

export const CANARY = { id: 1, name: "Canary Islands", provinces: ["es-gc", "es-tf"] };
export const PENINSULA = { id: 2, name: "Península", provinces: ["es-m", "es-pm"] };

/** The taxes under both fiscal positions, in percent. */
export const taxed = (igic: number, iva: number) => [
  { position_id: 1, tax: { name: "IGIC", percent: String(igic) } },
  { position_id: 2, tax: { name: "IVA", percent: String(iva) } },
];

const idOf = (name: string) =>
  1 + Buffer.from(name).reduce((sum, byte) => (sum * 31 + byte) % 1_000_000, 7);

const mapNonEmpty = <A, B>(all: ReadonlyArray<A>, f: (one: A) => B): readonly [B, ...Array<B>] => {
  const [first, ...rest] = all.map(f);
  if (first === undefined) {
    throw new Error("Odoo always sends at least one.");
  }
  return [first, ...rest];
};

/** Builds a Catalog Item through the bridge's own decoder, so that a test cannot invent a shape that Odoo never sends. */
export const itemOf = ({
  id,
  name = `Product ${id}`,
  description,
  brand,
  image = null,
  sold = true,
  colors = {},
  taxes = [],
  positionTaxes = [],
  variants,
}: ProductSketch): CatalogItem => {
  const titles = [...new Set(variants.flatMap(({ values = {} }) => Object.keys(values)))];
  const item: Item = {
    source_revision: { id, write_date: WRITTEN_AT },
    template: {
      active: sold,
      attributes: titles.map((title) => {
        const names = new Set(variants.flatMap(({ values = {} }) => values[title] ?? []));
        return {
          id: idOf(title),
          name: title,
          values: mapNonEmpty([...names], (value) => ({
            id: idOf(title + value),
            color: colors[value] ?? null,
            name: value,
            template_value_id: idOf(value),
          })),
          variant_creation_mode: "always",
        };
      }),
      description: description ?? null,
      id,
      integration_key: keyOf("8000", id),
      image,
      model: "product.template",
      name,
      position_taxes: positionTaxes,
      sale_ok: true,
      supplier_brand: brand === undefined ? null : brandKey(brand),
      taxes,
      write_date: WRITTEN_AT,
    },
    variants: mapNonEmpty(
      variants,
      ({
        id,
        sku = `SKU-${id}`,
        barcode = null,
        image = null,
        price = "10.00",
        sold = true,
        values = {},
      }) => ({
        active: sold,
        attribute_values: Object.entries(values).map(([title, value]) => ({
          attribute_id: idOf(title),
          value_id: idOf(title + value),
        })),
        barcode,
        default_code: sku,
        id,
        integration_key: keyOf("9000", id),
        image,
        model: "product.product",
        name: `Variant ${id}`,
        price,
        price_rule_id: null,
        sale_ok: true,
        write_date: WRITTEN_AT,
      }),
    ),
  };
  const [decoded] = decodeCatalogBatch({ ...EMPTY_BATCH, items: [item] }).items;
  if (decoded === undefined) {
    throw new Error("The decoder lost the item.");
  }
  return decoded;
};

/** The roles of one Product, by attribute name, as the shop keeps them. */
export const rolesOf = (id: number, roles: Readonly<Record<string, Decision>>) =>
  [
    keyOf("8000", id),
    Object.fromEntries(Object.entries(roles).map(([name, role]) => [String(idOf(name)), role])),
  ] as const;

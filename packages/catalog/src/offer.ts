import type { CatalogItem, CatalogVariant } from "@mze-store/odoo-bridge";
import { Array, Equal, HashMap, Record, Result } from "effect";
import type { SupplierBrand } from "./information";
import { Barcode, Sku, Variant } from "./listing";
import type { Choice, Listings, Product, ProductId, SalesChannelId, VariantId } from "./listing";
import { withoutTax } from "./price";
import type { Facts, Part } from "./roles";
import * as Taxes from "./tax";

/** One Product with all its Variants. Medusa takes and gives them together. */
export interface Offer {
  readonly product: Product;
  readonly variants: ReadonlyArray<Variant>;
}

/** Every Product at one moment, each with its Variants. */
export const all = <Moment extends string>({
  Product,
  Variant,
}: Listings<Moment>): ReadonlyArray<Offer> => {
  const variants = Map.groupBy(HashMap.values(Variant), ({ product }) => product);
  return HashMap.toValues(Product).map((product) => ({
    product,
    variants: variants.get(product.id) ?? [],
  }));
};

/** One part of an Odoo Product that is sold, and the Medusa records that stand for it. */
export interface Identified {
  readonly id: ProductId;
  readonly channel: SalesChannelId;
  readonly item: CatalogItem;
  readonly part: Part;
  readonly variants: ReadonlyArray<{
    readonly id: VariantId;
    readonly variant: CatalogVariant;
    /** What a Shopper chooses for it. Empty when the Product comes in one form. */
    readonly choice: Choice;
  }>;
}

/** Medusa wants an option on every Product. Odoo has none for a Product that comes in one form. */
const ONE_FORM = { Configuration: "Default" };

/** Odoo sells a Variant only when the Variant and its Product are both active and for sale. */
export const soldIn = ({ template, variants }: CatalogItem): ReadonlyArray<CatalogVariant> =>
  template.active && template.saleOk
    ? variants.filter(({ active, saleOk }) => active && saleOk)
    : [];

/** What tells the sold Variants of one Odoo Product apart. */
export const factsOf = (item: CatalogItem): Facts => ({
  name: item.template.name,
  attributes: item.template.attributes.flatMap(({ id, name, values, variantCreationMode }) =>
    variantCreationMode === "never"
      ? []
      : [
          {
            id: String(id),
            name,
            values: values.map(({ id: valueId, name: value, color }) => ({
              id: String(valueId),
              name: value,
              ...(color === null ? null : { color }),
            })),
          },
        ],
  ),
  variants: soldIn(item).map(({ name, attributeValues }) => ({
    name,
    values: Object.fromEntries(
      attributeValues.map(({ attributeId, valueId }) => [String(attributeId), String(valueId)]),
    ),
  })),
});

/** What Odoo says about all its Products. */
export interface Book {
  readonly rules: Taxes.Rules;
  /** By Integration Key. */
  readonly supplierBrands: ReadonlyMap<string, SupplierBrand>;
}

/**
 * Reads one part of an Odoo Product as the shop would sell it. A failure says
 * what to correct in Odoo.
 */
export const make = (
  { id, channel, item: { template }, part, variants: identified }: Identified,
  { rules, supplierBrands }: Book,
): Result.Result<Offer, string> =>
  Result.gen(function* () {
    const taxes = yield* Taxes.classOf(rules, template);
    const comesInOneForm = part.choices.length === 0;

    const variants = yield* Result.all(
      identified.map(({ id: variantId, variant, choice }) =>
        Result.gen(function* () {
          const price = yield* withoutTax(variant.price, template.taxes);
          const sku =
            variant.internalReference === null
              ? null
              : {
                  sku: Sku.make(variant.internalReference),
                  stock: Sku.make(variant.internalReference),
                };

          return Variant.make({
            id: variantId,
            product: id,
            choice: comesInOneForm ? ONE_FORM : choice,
            ...(price === undefined ? null : { price }),
            ...sku,
            ...(variant.barcode === null ? null : { barcode: Barcode.make(variant.barcode) }),
          });
        }),
      ),
    );

    const text = template.description?.trim();
    const supplierBrand =
      template.supplierBrand === null ? undefined : supplierBrands.get(template.supplierBrand);
    const odoo = {
      title: [template.name, ...part.names].join(" "),
      ...(text ? { text } : null),
      ...(supplierBrand === undefined ? null : { supplierBrand }),
    };

    return {
      product: {
        id,
        ...odoo,
        odoo,
        status: "draft",
        channel,
        ...(taxes === undefined ? null : { taxes }),
        options: comesInOneForm
          ? Record.map(ONE_FORM, Array.of)
          : Object.fromEntries(part.choices.map(({ title, values }) => [title, values])),
      },
      variants,
    } satisfies Offer;
  });

/** How a Variant is called: “250 ml / Citrus”. */
export const titleOf = (choice: Choice): string => Object.values(choice).join(" / ");

/** The same, or `undefined` for the only Variant of a Product without options. */
export const nameOf = (choice: Choice): string | undefined =>
  Equal.equals(choice, ONE_FORM) ? undefined : titleOf(choice);

/** Whether a Variant has this title only because Medusa wants one. A Shopper must not read it. */
export const isOnlyForm = (title: string): boolean => title === titleOf(ONE_FORM);

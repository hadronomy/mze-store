import type { CatalogAttribute, CatalogItem, CatalogVariant } from "@mze-store/odoo-bridge";
import { Array, Equal, HashMap, Record, Result } from "effect";
import { Barcode, Sku, Variant } from "./listing";
import type { Choice, Listings, Product, ProductId, SalesChannelId, VariantId } from "./listing";
import { withoutTax } from "./price";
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

/** An Odoo Product that is sold, and the Medusa records that stand for it. */
export interface Identified {
  readonly id: ProductId;
  readonly channel: SalesChannelId;
  readonly item: CatalogItem;
  readonly variants: ReadonlyArray<{ readonly id: VariantId; readonly variant: CatalogVariant }>;
}

/** Medusa wants an option on every Product. Odoo has none for a Product that comes in one form. */
const ONE_FORM = { Configuration: "Default" };

/** Odoo sells a Variant only when the Variant and its Product are both active and for sale. */
export const soldIn = ({ template, variants }: CatalogItem): ReadonlyArray<CatalogVariant> =>
  template.active && template.saleOk
    ? variants.filter(({ active, saleOk }) => active && saleOk)
    : [];

/**
 * Reads one Odoo Product as the shop would sell it. A failure says what to
 * correct in Odoo.
 */
export const make = (
  { id, channel, item: { template }, variants: identified }: Identified,
  rules: Taxes.Rules,
): Result.Result<Offer, string> =>
  Result.gen(function* () {
    const taxes = yield* Taxes.classOf(rules, template);
    const sold = identified.map(({ variant }) => variant);
    // Odoo keeps attributes for old Variants. A Shopper has nothing to choose there.
    const used = template.attributes.filter(
      (attribute) =>
        attribute.variantCreationMode !== "never" &&
        sold.some((variant) => valueOf(variant, attribute)),
    );
    yield* distinct(used, `Two attributes have the name`);
    for (const attribute of used) {
      yield* distinct(
        attribute.values,
        `The attribute “${attribute.name}” has two values with the name`,
      );
    }

    const variants = yield* Result.all(
      identified.map(({ id: variantId, variant }) =>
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
            choice: yield* choiceOf(variant, used),
            ...(price === undefined ? null : { price }),
            ...sku,
            ...(variant.barcode === null ? null : { barcode: Barcode.make(variant.barcode) }),
          });
        }),
      ),
    );

    const twins = Object.values(Array.groupBy(variants, ({ choice }) => titleOf(choice))).find(
      ({ length }) => length > 1,
    );
    if (twins) {
      return yield* Result.fail(
        used.length === 0
          ? `Nothing tells its ${twins.length} Variants apart. Archive the extra ones in Odoo.`
          : `${twins.length} Variants are all “${titleOf(twins[0].choice)}”. Archive the extra ones in Odoo.`,
      );
    }

    const options =
      used.length === 0
        ? Record.map(ONE_FORM, Array.of)
        : Object.fromEntries(
            used.map((attribute) => [
              attribute.name,
              attribute.values
                .filter((value) => sold.some((variant) => valueOf(variant, attribute) === value))
                .map(({ name }) => name),
            ]),
          );

    return {
      product: {
        id,
        title: template.name,
        status: "draft",
        channel,
        ...(taxes === undefined ? null : { taxes }),
        options,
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

const valueOf = ({ attributeValues }: CatalogVariant, { id, values }: CatalogAttribute) => {
  const taken = attributeValues.find(({ attributeId }) => attributeId === id);
  return values.find((value) => value.id === taken?.valueId);
};

const choiceOf = (
  variant: CatalogVariant,
  used: ReadonlyArray<CatalogAttribute>,
): Result.Result<Choice, string> => {
  if (used.length === 0) {
    return Result.succeed(ONE_FORM);
  }
  return Result.map(
    Result.all(
      used.map((attribute) =>
        Result.fromNullishOr(
          valueOf(variant, attribute),
          () =>
            `The Variant “${variant.name}” has no value for “${attribute.name}”. Complete it in Odoo.`,
        ).pipe(Result.map(({ name }) => [attribute.name, name] as const)),
      ),
    ),
    (choice): Choice => Object.fromEntries(choice),
  );
};

const distinct = (
  named: ReadonlyArray<{ readonly name: string }>,
  problem: string,
): Result.Result<void, string> => {
  const twice = named.find(
    ({ name }, index) => named.findIndex((other) => other.name === name) !== index,
  );
  return twice ? Result.fail(`${problem} “${twice.name}”. Rename one in Odoo.`) : Result.void;
};

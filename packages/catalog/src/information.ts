import type { CatalogBatch } from "@mze-store/odoo-bridge";
import { Equal, Schema, Struct } from "effect";

export const SupplierBrandId = Schema.NonEmptyString.pipe(Schema.brand("SupplierBrandId"));
export type SupplierBrandId = typeof SupplierBrandId.Type;

/** One line of the list in Odoo. */
export const SupplierBrand = Schema.Struct({
  id: SupplierBrandId,
  name: Schema.NonEmptyString,
});
export interface SupplierBrand extends Schema.Schema.Type<typeof SupplierBrand> {}

const FIELDS = {
  title: Schema.String,
  text: Schema.optionalKey(Schema.NonEmptyString),
  supplierBrand: Schema.optionalKey(SupplierBrand),
};

/**
 * What a Shopper reads about a Product, beside what Odoo said last.
 *
 * A field that differs from Odoo is the Operator's own. An absent field can be
 * their own too: then it is empty on purpose.
 */
export const Information = Schema.Struct({
  ...FIELDS,
  odoo: Schema.Struct({ ...FIELDS, title: Schema.optionalKey(FIELDS.title) }),
});
export type Information = typeof Information.Type;
export type FromOdoo = Information["odoo"];

export type Field = keyof typeof FIELDS;
export const fields = Struct.keys(FIELDS);

export const isOwn = (information: Information, field: Field): boolean =>
  !Equal.equals(information[field], information.odoo[field]);

/**
 * Takes what Odoo says now, and leaves alone what is the Operator's own. An own
 * value that Odoo says too is not an own value any more, so it follows from then on.
 */
export const follow = (now: Information, odoo: FromOdoo): Information => {
  const title = isOwn(now, "title") ? now.title : odoo.title;
  const text = isOwn(now, "text") ? now.text : odoo.text;
  const supplierBrand = isOwn(now, "supplierBrand") ? now.supplierBrand : odoo.supplierBrand;

  return {
    title: title ?? now.title,
    ...(text === undefined ? null : { text }),
    ...(supplierBrand === undefined ? null : { supplierBrand }),
    odoo,
  };
};

/** The list of Odoo, by its Integration Keys. A brand with a new name is the same one. */
export const brandsOf = ({
  supplierBrands,
}: Pick<CatalogBatch, "supplierBrands">): ReadonlyMap<string, SupplierBrand> =>
  new Map(
    supplierBrands.map(({ integrationKey, name }) => [
      integrationKey,
      { id: SupplierBrandId.make(`sbrand_${integrationKey}`), name },
    ]),
  );

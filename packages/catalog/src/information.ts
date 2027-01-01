import type { CatalogBatch } from "@mze-store/odoo-bridge";
import { Array, Equal, Schema, Struct } from "effect";

export const SupplierBrandId = Schema.NonEmptyString.pipe(Schema.brand("SupplierBrandId"));
export type SupplierBrandId = typeof SupplierBrandId.Type;

/** One line of the list in Odoo. */
export const SupplierBrand = Schema.Struct({
  id: SupplierBrandId,
  name: Schema.NonEmptyString,
});
export interface SupplierBrand extends Schema.Schema.Type<typeof SupplierBrand> {}

/** One image: its checksum when it came from Odoo, and its address when an Operator added it. */
export const ImageId = Schema.NonEmptyString.pipe(Schema.brand("ImageId"));
export type ImageId = typeof ImageId.Type;

/** In the order that a Shopper sees. Absent when there is none. */
export const Images = Schema.optionalKey(Schema.NonEmptyArray(ImageId));
export const imagesOf = (ids: Iterable<ImageId>): { readonly images?: typeof Images.Type } => {
  const images = [...new Set(ids)];
  return Array.isArrayNonEmpty(images) ? { images } : {};
};

const FIELDS = {
  title: Schema.String,
  text: Schema.optionalKey(Schema.NonEmptyString),
  supplierBrand: Schema.optionalKey(SupplierBrand),
  /** Those of the whole Product. A Variant can have more. */
  images: Images,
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
 * One value after Odoo said something. One that differs from what Odoo said before
 * is the Operator's own, and stays. When Odoo says the same, it follows from then on.
 */
const following = <A>(now: A, before: A, odoo: A): A => (Equal.equals(now, before) ? odoo : now);

/** What a Shopper reads after Odoo said something, with everything that is the Operator's own. */
export const follow = (now: Information, odoo: FromOdoo): Information => {
  const before = now.odoo;
  const text = following(now.text, before.text, odoo.text);
  const supplierBrand = following(now.supplierBrand, before.supplierBrand, odoo.supplierBrand);

  return {
    title: following<string | undefined>(now.title, before.title, odoo.title) ?? now.title,
    ...(text === undefined ? null : { text }),
    ...(supplierBrand === undefined ? null : { supplierBrand }),
    ...followImages(now, odoo),
    odoo,
  };
};

export interface Pictured {
  readonly images?: typeof Images.Type;
  readonly odoo: { readonly images?: typeof Images.Type };
}

/** The same rule for the images alone, which a Variant has too. */
export const followImages = (now: Pictured, odoo: Pictured["odoo"]): Pictured => {
  const images = following(now.images, now.odoo.images, odoo.images);
  return { ...(images === undefined ? null : { images }), odoo };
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

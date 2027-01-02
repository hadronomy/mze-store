import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Information, VariantId } from "@mze-store/catalog";
import type { Offer } from "@mze-store/catalog";
import type { StoredInformation } from "~/modules/information/service";

/*
 * Medusa's side of what a Shopper reads and sees of a Product. Medusa has the title,
 * the text and the images itself, so an edit in its own form counts. Our record has the rest.
 */

/** What `readInformation` needs of a Product. */
export const INFORMATION_FIELDS = [
  "title",
  "description",
  "product_information.supplier_brand_id",
  "product_information.odoo_title",
  "product_information.odoo_text",
  "product_information.odoo_supplier_brand_id",
  "product_information.odoo_images",
  "product_information.odoo_variant_images",
  "images.id",
  "images.url",
  "images.rank",
  "images.variants.id",
  "variants.id",
] as const;

const Checksums = z.unknown().pipe(z.array(z.string()));

/** A Product from Query. The type of a link that only reads does not say that it can be absent. */
const Stored = z.object({
  title: z.string(),
  description: z.string().nullish(),
  product_information: z
    .object({
      supplier_brand_id: z.string().nullable(),
      odoo_title: z.string().nullable(),
      odoo_text: z.string().nullable(),
      odoo_supplier_brand_id: z.string().nullable(),
      odoo_images: Checksums.nullable(),
      odoo_variant_images: z.record(z.string(), Checksums).nullable(),
    })
    .nullish(),
  images: z
    .array(
      z.object({
        id: z.string(),
        url: z.string(),
        rank: z.number(),
        variants: z.array(z.object({ id: z.string() }).nullable()).nullish(),
      }),
    )
    .nullish(),
  variants: z.array(z.object({ id: z.string() })).nullish(),
});

/** What the records of a Product point to. */
export interface Known {
  readonly brands: ReadonlyMap<string, Information.SupplierBrand>;
  /** Each image of Odoo by the address of its file. */
  readonly images: ReadonlyMap<string, Information.ImageId>;
}

export async function readKnown(container: MedusaContainer): Promise<Known> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const [brands, images] = await Promise.all([
    query.graph({ entity: "supplier_brand", fields: ["id", "name"] }),
    query.graph({ entity: "odoo_image", fields: ["id", "url"] }),
  ]);

  return {
    brands: new Map(
      brands.data.map(({ id, name }) => [id, { id: Information.SupplierBrandId.make(id), name }]),
    ),
    images: new Map(images.data.map(({ id, url }) => [url, Information.ImageId.make(id)])),
  };
}

const imagesFrom = (ids: ReadonlyArray<string> | null | undefined) =>
  Information.imagesOf((ids ?? []).map((id) => Information.ImageId.make(id)));

/** Reads a Product that Query found with `INFORMATION_FIELDS`. */
export const readInformation = (product: z.input<typeof Stored>, known: Known) => {
  const {
    title,
    description,
    product_information: stored,
    images,
    variants,
  } = Stored.parse(product);
  const brandOf = (id: string | null | undefined) => {
    const supplierBrand = known.brands.get(id ?? "");
    return supplierBrand === undefined ? null : { supplierBrand };
  };
  const inOrder = (images ?? []).toSorted((one, other) => one.rank - other.rank);
  const shown = (those: typeof inOrder) =>
    Information.imagesOf(
      those.map(({ url }) => known.images.get(url) ?? Information.ImageId.make(url)),
    );

  return {
    product: {
      title,
      ...(description ? { text: description } : null),
      ...brandOf(stored?.supplier_brand_id),
      // Medusa shows an image without a Variant for all of them.
      ...shown(inOrder.filter((image) => !image.variants?.length)),
      odoo: {
        ...(stored?.odoo_title ? { title: stored.odoo_title } : null),
        ...(stored?.odoo_text ? { text: stored.odoo_text } : null),
        ...brandOf(stored?.odoo_supplier_brand_id),
        ...imagesFrom(stored?.odoo_images),
      },
    },
    variants: (variants ?? []).map(({ id }) => ({
      id: VariantId.make(id),
      ...shown(inOrder.filter((image) => image.variants?.some((variant) => variant?.id === id))),
      odoo: imagesFrom(stored?.odoo_variant_images?.[id]),
    })),
  } satisfies Offer.Shown;
};

/** The part that Medusa has no field for. */
export const recordOf = ({
  product: { id, supplierBrand, odoo },
  variants,
}: Offer.Offer): StoredInformation => ({
  product_id: id,
  supplier_brand_id: supplierBrand?.id ?? null,
  odoo_title: odoo.title ?? null,
  odoo_text: odoo.text ?? null,
  odoo_supplier_brand_id: odoo.supplierBrand?.id ?? null,
  odoo_images: odoo.images ? [...odoo.images] : null,
  odoo_variant_images: Object.fromEntries(
    variants.map((variant) => [variant.id, variant.odoo.images ?? []]),
  ),
});

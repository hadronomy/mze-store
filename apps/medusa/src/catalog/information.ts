import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Content, Information, VariantId } from "@mze-store/catalog";
import type { Offer } from "@mze-store/catalog";
import { Equal } from "effect";
import type { ProductInformation } from "~/api/admin/catalog/types";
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
  "product_information.odoo_news",
  "images.id",
  "images.url",
  "images.rank",
  "images.variants.id",
  "variants.id",
] as const;

const Checksums = z.unknown().pipe(z.array(z.string()));
const Fields = z.unknown().pipe(z.array(z.enum(Information.fields)));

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
      odoo_news: Fields.nullable(),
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

/** The address of each image. One that an Operator added is its address already. */
export const addressesOf = ({ images }: Known) => {
  const addresses = new Map([...images].map(([url, id]) => [id, url]));
  return (id: Information.ImageId): string => addresses.get(id) ?? id;
};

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

/** What the shop shows, and the fields of which an Operator did not see the new value of Odoo. */
export interface ReadInformation extends Offer.Shown {
  /** Absent before the first import. */
  readonly news?: ReadonlyArray<Information.Field>;
}

/** Reads a Product that Query found with `INFORMATION_FIELDS`. */
export const readInformation = (product: z.input<typeof Stored>, known: Known): ReadInformation => {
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
    ...(stored ? { news: stored.odoo_news ?? [] } : null),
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
  };
};

/** The facts that only an Operator gives. */
const Facts = z.object({
  product_information: z
    .object({
      kind: z.enum(Content.Kind.literals).nullable(),
      latin_name: z.string().nullable(),
      content_amount: z.number().nullable(),
      content_unit: z.enum(Content.Unit.literals).nullable(),
      snippet_title: z.string().nullable(),
      snippet_text: z.string().nullable(),
      is_first: z.boolean(),
    })
    .nullish(),
  variants: z
    .array(z.object({ options: z.array(z.object({ value: z.string() })).nullish() }))
    .nullish(),
});

/** What `describe` needs of a Product. */
export const DESCRIBED_FIELDS = [
  ...INFORMATION_FIELDS,
  "product_information.kind",
  "product_information.latin_name",
  "product_information.content_amount",
  "product_information.content_unit",
  "product_information.snippet_title",
  "product_information.snippet_text",
  "product_information.is_first",
  "variants.options.value",
] as const;

/** What an Operator sees of a Product that Query found with `DESCRIBED_FIELDS`. */
export const describe = (
  found: z.input<typeof Stored> & z.input<typeof Facts>,
  known: Known,
): ProductInformation => {
  const { product, variants, news = [] } = readInformation(found, known);
  const { product_information: facts, variants: choices } = Facts.parse(found);
  const { odoo } = product;
  const addressOf = addressesOf(known);
  const hasOwnImages = variants.some(
    ({ images, odoo: said }) => !Equal.equals(images, said.images),
  );

  return {
    supplier_brand: product.supplierBrand ?? null,
    kind: facts?.kind ?? null,
    latin_name: facts?.latin_name ?? null,
    content:
      facts?.content_amount && facts.content_unit
        ? { amount: facts.content_amount, unit: facts.content_unit }
        : null,
    choice_contents:
      Content.inChoices(
        (choices ?? []).map(({ options }) => (options ?? []).map(({ value }) => value)),
      ) ?? [],
    snippet: { title: facts?.snippet_title ?? null, text: facts?.snippet_text ?? null },
    is_first: facts?.is_first ?? false,
    odoo:
      odoo.title === undefined
        ? null
        : {
            title: odoo.title,
            text: odoo.text ?? null,
            supplier_brand: odoo.supplierBrand ?? null,
            images: (odoo.images ?? []).map(addressOf),
          },
    own: Information.fields.filter(
      (field) => Information.isOwn(product, field) || (field === "images" && hasOwnImages),
    ),
    news: [...news],
  };
};

/** What the card of one Product shows. */
export async function describeInformation(
  container: MedusaContainer,
  id: string,
): Promise<ProductInformation | null> {
  const [known, { data }] = await Promise.all([
    readKnown(container),
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "product",
      fields: [...DESCRIBED_FIELDS],
      filters: { id },
    }),
  ]);
  const [found] = data;

  return found ? describe(found, known) : null;
}

/** An own field is news when Odoo changed its value below it, until an Operator looks at it. */
const newsAfter = (
  before: ReadInformation | undefined,
  { product }: Offer.Offer,
): ReadonlyArray<Information.Field> =>
  before?.news === undefined
    ? []
    : Information.fields.filter(
        (field) =>
          Information.isOwn(product, field) &&
          (before.news?.includes(field) ||
            !Equal.equals(before.product.odoo[field], product.odoo[field])),
      );

/** The part that Medusa has no field for. */
export const recordOf = (
  offer: Offer.Offer,
  before: ReadInformation | undefined,
): StoredInformation => {
  const { id, supplierBrand, odoo } = offer.product;

  return {
    product_id: id,
    supplier_brand_id: supplierBrand?.id ?? null,
    odoo_title: odoo.title ?? null,
    odoo_text: odoo.text ?? null,
    odoo_supplier_brand_id: odoo.supplierBrand?.id ?? null,
    odoo_images: odoo.images ? [...odoo.images] : null,
    odoo_variant_images: Object.fromEntries(
      offer.variants.map((variant) => [variant.id, variant.odoo.images ?? []]),
    ),
    odoo_news: [...newsAfter(before, offer)],
  };
};

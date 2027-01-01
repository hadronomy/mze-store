import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { batchVariantImagesWorkflow } from "@medusajs/medusa/core-flows";
import type { Information, Offer, ProductId } from "@mze-store/catalog";
import { Equal } from "effect";
import { addressesOf } from "./information";
import type { Known } from "./information";

/*
 * Medusa has a list of images on a Product. One that is linked to Variants shows
 * with those alone, and one without a link shows with all of them.
 */

interface StoredImages {
  readonly thumbnail?: string | null;
  readonly images?: ReadonlyArray<{ readonly id: string; readonly url: string }> | null;
}

const allOf = ({ product, variants }: Offer.Shown): ReadonlyArray<Information.ImageId> => [
  ...new Set([product, ...variants].flatMap(({ images = [] }) => images)),
];

/**
 * The images of a Product as Medusa takes them, first those of the whole Product.
 * Nothing when Medusa has the same ones, so the order of an Operator stays.
 */
export function imagesInput(
  known: Known,
  offer: Offer.Shown,
  stored?: StoredImages & { readonly shown: Offer.Shown },
) {
  const wanted = allOf(offer);
  const isSame =
    Equal.equals(offer.product.images, stored?.shown.product.images) &&
    Equal.equals(new Set(wanted), new Set(stored ? allOf(stored.shown) : []));
  if (isSame) {
    return null;
  }

  const addresses = wanted.map(addressesOf(known));
  const ids = new Map(stored?.images?.map(({ id, url }) => [url, id]));
  const isShown = addresses.some((url) => url === stored?.thumbnail);

  return {
    images: addresses.map((url) => {
      const id = ids.get(url);
      return id === undefined ? { url } : { id, url };
    }),
    thumbnail: (isShown ? stored?.thumbnail : addresses[0]) ?? null,
  };
}

/** Links the images to their Variants. Medusa has them on the Product by now. */
export async function hangImages(
  container: MedusaContainer,
  known: Known,
  id: ProductId,
  { variants }: Offer.Shown,
): Promise<void> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: ["id", "images.id", "images.url", "images.variants.id"],
    filters: { id },
  });
  const images = data[0]?.images ?? [];
  const addressOf = addressesOf(known);

  for (const { id: variantId, images: own = [] } of variants) {
    const wanted = new Set(own.map(addressOf));
    const isLinked = (image: (typeof images)[number]) =>
      image.variants?.some((variant) => variant?.id === variantId) ?? false;
    const add = images.filter((image) => wanted.has(image.url) && !isLinked(image));
    const remove = images.filter((image) => !wanted.has(image.url) && isLinked(image));
    if (add.length + remove.length > 0) {
      await batchVariantImagesWorkflow(container).run({
        input: {
          variant_id: variantId,
          add: add.map((image) => image.id),
          remove: remove.map((image) => image.id),
        },
      });
    }
  }
}

interface Illustrated {
  readonly thumbnail?: string | null | undefined;
  readonly images?:
    | ReadonlyArray<{ readonly url: string; readonly rank: number }>
    | null
    | undefined;
}

/** The image that stands for a Product in a list. The form of Medusa saves images without a thumbnail. */
export const coverOf = ({ thumbnail, images }: Illustrated): string | undefined =>
  thumbnail ?? images?.toSorted((one, other) => one.rank - other.rank)[0]?.url;

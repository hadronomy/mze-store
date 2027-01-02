import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  generateEntityId,
  MedusaError,
  toHandle,
} from "@medusajs/framework/utils";
import {
  createProductOptionsWorkflow,
  createProductsWorkflow,
  deleteProductVariantsWorkflow,
  updateInventoryItemsWorkflow,
  updateProductOptionsWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows";
import {
  Barcode,
  Listing,
  Offer,
  Price,
  ProductId,
  Proposal,
  SalesChannelId,
  Shop,
  Sku,
  Taxes,
  VariantId,
} from "@mze-store/catalog";
import type { Product, Variant } from "@mze-store/catalog";
import { Effect, Equal, HashSet, Layer, Option, Schema } from "effect";
import { findShippingProfile, findStore } from "~/territory/queries";
import { messageOf } from "~/workflows/error-message";
import { keepOdooImageWorkflow } from "~/workflows/keep-odoo-image";
import {
  bringSupplierBrandsWorkflow,
  saveProductInformationWorkflow,
} from "~/workflows/save-product-information";
import { INFORMATION_FIELDS, readInformation, readKnown, recordOf } from "./information";
import type { Known, ReadInformation } from "./information";
import { hangImages, imagesInput } from "./images";
import { allowIncomplete } from "./publishing";
import { bringClasses, followPlaces, readTaxBook, regionsOf, taxesOf } from "./taxes";

const PARALLEL_PRODUCTS = 4;

/** Where a Variant keeps its Price Proposal: in its metadata. */
const PRICE_PROPOSAL = "price_proposal";
const readProposal = Schema.decodeUnknownOption(Proposal);
/** Where a Product that waits to leave says so. */
const WAITS_TO_LEAVE = "waits_to_leave";

export interface Settings {
  readonly channel: SalesChannelId;
  readonly currency: string;
  readonly shippingProfileId: string;
}

/** Medusa as the shop that an import reads and writes. Every write is a Medusa workflow, so its events and hooks run. */
export const layer = (container: MedusaContainer) =>
  Layer.effect(
    Shop.Service,
    Effect.gen(function* () {
      const settings = yield* attempt(() => findSettings(container));
      const { channel, currency } = settings;
      const taxRegions = regionsOf(yield* attempt(() => readTaxBook(container)));

      return Shop.Service.of({
        channel,
        currency,
        taxRegions,
        follow: ({ supplierBrands, ...rules }) =>
          attempt(async () => {
            await bringSupplierBrandsWorkflow(container).run({ input: supplierBrands });
            await followPlaces(container, rules);
          }),
        pictures: attempt(async () => new Set((await readKnown(container)).images.values())),
        keepPicture: ({ checksum, content, mimeType }) =>
          attempt(async () => {
            await keepOdooImageWorkflow(container).run({
              input: { checksum, mimeType, content: Buffer.from(content).toString("base64") },
            });
          }),
        nextProductId: Effect.sync(() => ProductId.make(generateEntityId(undefined, "prod"))),
        nextVariantId: Effect.sync(() => VariantId.make(generateEntityId(undefined, "variant"))),
        ordered: attempt(() => readOrdered(container)),
        read: attempt(() => readRecords(container, settings)).pipe(
          Effect.flatMap((records) => Effect.fromResult(Listing.state("Live", records))),
          Effect.catchTag("Contested", ({ field, value }) =>
            Effect.fail(
              new Shop.ShopFailed({
                message: `Two records in Medusa have the ${field} “${value}”.`,
              }),
            ),
          ),
        ),
        write: Effect.fn("MedusaShop.write")(function* ({ remove, put, next }) {
          if (remove.Variant.length > 0) {
            const ids = remove.Variant.map(({ id }) => id);
            yield* attempt(() => deleteProductVariantsWorkflow(container).run({ input: { ids } }));
          }

          const touched = new Set([
            ...put.Product.map(({ id }) => id),
            ...put.Variant.map(({ product }) => product),
          ]);
          const offers = Offer.all(next).filter(({ product }) => touched.has(product.id));
          // First, so that a Product never has its new price with its old tax for long.
          const types = yield* attempt(() =>
            bringClasses(
              container,
              offers.map(({ product }) => product),
            ),
          );
          const typeOf = ({ taxes }: Product) => (taxes && types.get(Taxes.titleOf(taxes))) ?? null;
          const known = yield* attempt(() => readKnown(container));
          const existing = yield* attempt(() =>
            readExisting(
              container,
              known,
              offers.map(({ product }) => product.id),
            ),
          );
          const added = offers.filter(({ product }) => !existing.has(product.id));
          const handles = yield* attempt(() => freeHandles(container, added));

          const [written, refused] = yield* Effect.partition(
            offers,
            (wanted) => {
              const { id } = wanted.product;
              const stored = existing.get(id);
              // Medusa has it newer than `next`, when an Operator writes during an import.
              const offer = stored ? Offer.keepingOwn(stored.shown, wanted) : wanted;
              const typeId = typeOf(offer.product);
              return attempt(async () => {
                if (stored) {
                  await updateProduct(container, settings, known, offer, typeId, stored);
                } else {
                  await createProduct(container, settings, known, offer, typeId, handles.get(id));
                }
                await hangImages(container, known, id, offer);
                await updateStock(container, offer.variants);

                return recordOf(offer, stored?.shown);
              }).pipe(
                Effect.mapError(({ message }): Shop.Refused => ({ product: id, reason: message })),
              );
            },
            { concurrency: PARALLEL_PRODUCTS },
          );

          // Last. After a stop, the next import finds the new words and images in Medusa, and they
          // are those of Odoo. The other way round, the old ones would look like an Operator's.
          if (written.length > 0) {
            yield* attempt(() => saveProductInformationWorkflow(container).run({ input: written }));
          }

          return refused;
        }),
      });
    }),
  );

/** Odoo can replace every Variant of a Published Product, and then it waits for an Operator. */
const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({
    try: () => allowIncomplete(run),
    catch: (error) => new Shop.ShopFailed({ message: messageOf(error) }),
  });

const queryOf = (container: MedusaContainer) => container.resolve(ContainerRegistrationKeys.QUERY);

export async function findSettings(container: MedusaContainer): Promise<Settings> {
  const [store, profile] = await Promise.all([
    findStore(container),
    findShippingProfile(container),
  ]);
  const currency = store?.supported_currencies?.find((supported) => supported?.is_default);
  if (!store?.default_sales_channel_id || !currency || !profile) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "The store needs a default Sales Channel, currency and shipping profile. Run the seed first.",
    );
  }

  return {
    channel: SalesChannelId.make(store.default_sales_channel_id),
    currency: currency.currency_code.toLowerCase(),
    shippingProfileId: profile.id,
  };
}

/** The Variants that a Shopper bought and nobody shipped yet. Medusa reserves stock for exactly those. */
async function readOrdered(container: MedusaContainer) {
  const query = queryOf(container);
  const { data: reservations } = await query.graph({
    entity: "reservation",
    fields: ["inventory_item_id"],
  });
  if (reservations.length === 0) {
    return HashSet.empty<VariantId>();
  }

  const { data: links } = await query.graph({
    entity: "product_variant_inventory_item",
    fields: ["variant_id"],
    filters: {
      inventory_item_id: [
        ...new Set(reservations.map(({ inventory_item_id }) => inventory_item_id)),
      ],
    },
  });

  return HashSet.fromIterable(links.map(({ variant_id }) => VariantId.make(variant_id)));
}

/**
 * Every Product, or only those in `ids`. Those that an Operator made by hand
 * are there too, because their SKUs are taken as well.
 */
export async function readRecords(
  container: MedusaContainer,
  { channel, currency }: Settings,
  ids?: ReadonlyArray<string>,
) {
  const [book, known] = await Promise.all([readTaxBook(container), readKnown(container)]);
  const { data } = await queryOf(container).graph({
    entity: "product",
    filters: ids ? { id: [...ids] } : {},
    fields: [
      "id",
      "type_id",
      ...INFORMATION_FIELDS,
      "status",
      "metadata",
      "sales_channels.id",
      "options.title",
      "options.values.value",
      "options.values.rank",
      "variants.id",
      "variants.sku",
      "variants.barcode",
      "variants.metadata",
      "variants.options.value",
      "variants.options.option.title",
      "variants.price_set.prices.*",
      "variants.inventory_items.inventory.id",
      "variants.inventory_items.inventory.sku",
    ],
  });
  // Variants can share one Inventory Item. The first one stands for it.
  const seen = new Set<string>();
  const shelf = data.map((product) => ({ product, shown: readInformation(product, known) }));

  return {
    Product: shelf.map(({ product, shown }): Product => {
      const taxes = taxesOf(book, product);

      return {
        id: ProductId.make(product.id),
        ...shown.product,
        status: product.status,
        ...(product.sales_channels?.some((linked) => linked?.id === channel) ? { channel } : null),
        ...(product.metadata?.[WAITS_TO_LEAVE] === true ? { proposal: "leave" as const } : null),
        options: Object.fromEntries(
          (product.options ?? []).map(({ title, values }) => [title, valuesInOrder(values)]),
        ),
        ...(taxes === undefined ? null : { taxes }),
      };
    }),
    Variant: shelf.flatMap(({ product, shown }) =>
      (product.variants ?? []).map((variant, index): Variant => {
        const price = variant.price_set?.prices?.find(
          (candidate) => candidate !== null && isBasePrice(candidate, currency),
        );
        const stock = variant.inventory_items?.[0]?.inventory;
        const isFirst = stock && !seen.has(stock.id);
        if (stock) {
          seen.add(stock.id);
        }

        return {
          odoo: {},
          ...shown.variants[index],
          id: VariantId.make(variant.id),
          product: ProductId.make(product.id),
          choice: Object.fromEntries(
            (variant.options ?? []).map(({ value, option }) => [option?.title ?? "", value]),
          ),
          ...(price && Number(price.amount) > 0
            ? { price: Price.make(Number(price.amount)) }
            : null),
          ...Option.match(readProposal(variant.metadata?.[PRICE_PROPOSAL]), {
            onNone: () => null,
            onSome: (proposal) => ({ proposal }),
          }),
          ...(variant.sku ? { sku: Sku.make(variant.sku) } : null),
          ...(variant.barcode ? { barcode: Barcode.make(variant.barcode) } : null),
          ...(isFirst && stock.sku ? { stock: Sku.make(stock.sku) } : null),
        };
      }),
    ),
  };
}

const valuesInOrder = (
  values: ReadonlyArray<{ readonly value: string; readonly rank?: number | null }>,
) =>
  [...values].sort((one, other) => (one.rank ?? 0) - (other.rank ?? 0)).map(({ value }) => value);

interface StoredPrice {
  readonly currency_code?: string | null;
  readonly price_list_id?: string | null;
  readonly rules_count?: number | null;
  readonly min_quantity?: unknown;
}

/** The price for one piece, for everybody. A sale or a group of Customers adds others. */
const isBasePrice = (price: StoredPrice, currency: string) =>
  price.currency_code === currency &&
  !price.price_list_id &&
  !price.rules_count &&
  (price.min_quantity ?? null) === null;

interface Existing extends FoundProduct {
  readonly shown: ReadInformation;
}
type FoundProduct = Awaited<ReturnType<typeof findExisting>>[number];

const findExisting = async (container: MedusaContainer, ids: ReadonlyArray<ProductId>) => {
  const { data } = await queryOf(container).graph({
    entity: "product",
    fields: [
      "id",
      ...INFORMATION_FIELDS,
      "thumbnail",
      "options.id",
      "options.title",
      "options.is_exclusive",
      "options.values.value",
      "options.values.rank",
      "variants.metadata",
    ],
    filters: { id: [...ids] },
  });

  return data;
};

export const readExisting = async (
  container: MedusaContainer,
  known: Known,
  ids: ReadonlyArray<ProductId>,
) => {
  const products = await findExisting(container, ids);

  return new Map<ProductId, Existing>(
    products.map((product) => [
      ProductId.make(product.id),
      { ...product, shown: readInformation(product, known) },
    ]),
  );
};

/** A web address for each new Product: “aloe”, then “aloe-2” for the next one with that name. */
async function freeHandles(container: MedusaContainer, offers: ReadonlyArray<Offer.Offer>) {
  if (offers.length === 0) {
    return new Map<ProductId, string>();
  }
  const { data } = await queryOf(container).graph({ entity: "product", fields: ["handle"] });
  const taken = new Set(data.map(({ handle }) => handle));

  return new Map(
    offers.map(({ product }) => {
      // Medusa keeps an accent, and a browser then shows “jab%C3%B3n” in a copied address.
      const plain = product.title.normalize("NFD").replaceAll(/\p{Diacritic}/gu, "");
      const handle = firstFree(toHandle(plain) || "product", taken);
      taken.add(handle);
      return [product.id, handle] as const;
    }),
  );
}

const firstFree = (name: string, taken: ReadonlySet<string>, count = 1): string => {
  const candidate = count === 1 ? name : `${name}-${count}`;
  return taken.has(candidate) ? firstFree(name, taken, count + 1) : candidate;
};

async function createProduct(
  container: MedusaContainer,
  { currency, shippingProfileId }: Settings,
  known: Known,
  offer: Offer.Offer,
  typeId: string | null,
  handle: string | undefined,
) {
  const { product, variants } = offer;
  await createProductsWorkflow(container).run({
    input: {
      products: [
        {
          id: product.id,
          title: product.title,
          ...(product.text === undefined ? null : { description: product.text }),
          ...imagesInput(known, offer),
          status: product.status,
          handle,
          ...(typeId === null ? null : { type_id: typeId }),
          shipping_profile_id: shippingProfileId,
          sales_channels: channelsOf(product),
          options: Object.entries(product.options).map(exclusiveOption),
          variants: variants.map((variant) => variantInput(variant, currency)),
        },
      ],
    },
  });
}

/**
 * Only the words and images that Odoo changed are sent, and never the status: an Operator
 * can write both while an import runs.
 */
async function updateProduct(
  container: MedusaContainer,
  { currency }: Settings,
  known: Known,
  offer: Offer.Offer,
  typeId: string | null,
  stored: Existing,
) {
  const { product, variants } = offer;
  const kept = stored.options.filter(({ title, values }) =>
    Equal.equals(product.options[title], valuesInOrder(values)),
  );
  const missing = Object.entries(product.options).filter(
    ([title]) => !kept.some((option) => option.title === title),
  );
  const stale = stored.options.filter((option) => !kept.includes(option));
  // Medusa finds the option of a Variant by its title, so an old option steps aside for its replacement.
  for (const { id } of stale.filter(
    (option) => option.is_exclusive && option.title in product.options,
  )) {
    await updateProductOptionsWorkflow(container).run({
      input: { selector: { id }, update: { title: id } },
    });
  }
  const { result: created } =
    missing.length === 0
      ? { result: [] }
      : await createProductOptionsWorkflow(container).run({
          input: { product_options: missing.map(exclusiveOption) },
        });

  await updateProductsWorkflow(container).run({
    input: {
      products: [
        {
          id: product.id,
          ...(product.title === stored.shown.product.title ? null : { title: product.title }),
          ...(product.text === stored.shown.product.text
            ? null
            : { description: product.text ?? null }),
          ...imagesInput(known, offer, stored),
          type_id: typeId,
          sales_channels: channelsOf(product),
          // Medusa adds this to the metadata of a Product, and an empty text removes the key.
          metadata: { [WAITS_TO_LEAVE]: product.proposal === "leave" ? true : "" },
          ...(missing.length + stale.length === 0
            ? null
            : { option_ids: [...kept, ...created].map(({ id }) => id) }),
          variants: variants.map((variant) => ({
            ...variantInput(variant, currency),
            // Medusa replaces the metadata of a Variant, and an Operator can keep notes there.
            metadata: {
              ...stored.variants.find(({ id }) => id === variant.id)?.metadata,
              [PRICE_PROPOSAL]: variant.proposal,
            },
          })),
        },
      ],
    },
  });
}

/** Medusa copies the SKU of a new Variant to its Inventory Item, and never looks at it again. */
async function updateStock(container: MedusaContainer, variants: ReadonlyArray<Variant>) {
  const wanted = new Map(variants.map(({ id, stock }) => [id as string, stock ?? null]));
  const { data } = await queryOf(container).graph({
    entity: "variant",
    fields: ["id", "inventory_items.inventory.id", "inventory_items.inventory.sku"],
    filters: { id: [...wanted.keys()] },
  });
  const updates = data.flatMap(({ id, inventory_items }) => {
    const item = inventory_items?.[0]?.inventory;
    const sku = wanted.get(id) ?? null;
    return item && (item.sku ?? null) !== sku ? [{ id: item.id, sku }] : [];
  });
  if (updates.length > 0) {
    await updateInventoryItemsWorkflow(container).run({ input: { updates } });
  }
}

const channelsOf = ({ channel }: Product) => (channel === undefined ? [] : [{ id: channel }]);

const exclusiveOption = ([title, values]: [string, ReadonlyArray<string>]) => ({
  title,
  values: [...values],
  is_exclusive: true,
});

/** Medusa keeps a field that is absent, so a value that must go is `null`. */
const variantInput = ({ id, choice, price, sku, barcode }: Variant, currency: string) => ({
  id,
  title: Offer.titleOf(choice),
  sku: sku ?? null,
  barcode: barcode ?? null,
  manage_inventory: true,
  options: choice,
  prices: price === undefined ? [] : [{ amount: price, currency_code: currency }],
});

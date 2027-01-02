import type { MedusaContainer } from "@medusajs/framework/types";
import { ProductStatus } from "@medusajs/framework/utils";
import { Lines, Offer } from "@mze-store/catalog";
import type {
  CatalogProductResponse,
  LeavingProduct,
  OverviewResponse,
  WaitingPrice,
} from "~/api/admin/catalog/types";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { readDivision } from "./division";
import { isAboutImports } from "./filter";
import type { Filter } from "./filter";
import { describeInformation } from "./information";
import { findNeeds } from "./publishing";
import { findSettings, readRecords } from "./shop";
import { readShopperPrices } from "./shopper-prices";

/** What waits for an Operator: prices, Products that leave, complete drafts, and Products to correct in Odoo. */
export async function readOverview(
  container: MedusaContainer,
  filter: Filter,
): Promise<OverviewResponse> {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const settings = await findSettings(container);
  const [records, latestRead, drafts] = await Promise.all([
    readRecords(container, settings),
    catalog.latestRead(),
    findNeeds(container, { status: [ProductStatus.DRAFT, ProductStatus.PROPOSED] }),
  ]);
  const inShop = new Set<string>(
    records.Product.flatMap(({ id, channel }) => (channel === undefined ? [] : (id as string))),
  );
  const sellable = drafts.filter(({ id, isInOdoo }) => isInOdoo && inShop.has(id));
  const complete = sellable.filter(({ missing }) => missing.length === 0);
  const prices = Map.groupBy(records.Variant, ({ product }): string => product);
  const [waiting, leaving] = await Promise.all([
    describeWaiting(container, records),
    describeLeaving(container, records),
  ]);
  const isWanted = (product: string, ...kinds: ReadonlyArray<Lines.Kind>) =>
    !isAboutImports(filter) &&
    (filter.products?.has(product) ?? true) &&
    (filter.kinds === undefined || kinds.some((kind) => filter.kinds?.has(kind)));

  return {
    currency_code: settings.currency,
    waiting: waiting.filter(
      ({ product_id: product, before }) =>
        filter.proposal !== "approved" &&
        // A Variant without a price is new, or it lost its price before. The shop
        // cannot tell which, so both filters find it.
        (before === null ? isWanted(product, "price", "new Variant") : isWanted(product, "price")),
    ),
    waiting_count: waiting.length,
    leaving: leaving.filter(
      ({ id }) => filter.proposal !== "approved" && isWanted(id, "left the shop"),
    ),
    leaving_count: leaving.length,
    drafts: {
      complete: complete
        .filter(({ id }) => filter.proposal === undefined && isWanted(id, "draft"))
        .toSorted(Lines.byTitle)
        .map(({ id, title, thumbnail }) => ({
          id,
          title,
          thumbnail,
          prices: (prices.get(id) ?? []).flatMap(({ price }) => price ?? []),
        })),
      complete_count: complete.length,
      incomplete_count: sellable.length - complete.length,
    },
    problems: latestRead?.problems ?? [],
  };
}

/** The same for one Product. */
export async function readCatalogProduct(
  container: MedusaContainer,
  id: string,
): Promise<CatalogProductResponse | null> {
  const settings = await findSettings(container);
  const [records, [needs], information] = await Promise.all([
    readRecords(container, settings, [id]),
    findNeeds(container, { id: [id] }),
    describeInformation(container, id),
  ]);
  if (!needs || !information) {
    return null;
  }

  return {
    currency_code: settings.currency,
    is_in_odoo: needs.isInOdoo,
    information,
    missing: needs.missing,
    waiting: await describeWaiting(container, records),
    waits_to_leave: records.Product.some(({ proposal }) => proposal === "leave"),
    division: await readDivision(container, id, settings.channel),
    shopper_prices: await readShopperPrices(
      container,
      id,
      records.Product[0]?.taxes,
      settings.currency,
      information,
    ),
  };
}

type Records = Awaited<ReturnType<typeof readRecords>>;

async function describeWaiting(
  container: MedusaContainer,
  { Variant }: Records,
): Promise<Array<WaitingPrice>> {
  const waiting = Variant.filter(({ proposal }) => proposal !== undefined);
  if (waiting.length === 0) {
    return [];
  }
  const products = await findNeeds(container, {
    id: [...new Set(waiting.map(({ product }) => product))],
  });
  const byId = new Map(products.map((product) => [product.id, product]));

  return waiting
    .map(({ id, product, choice, sku, price, proposal }) => ({
      variant_id: id,
      product_id: product,
      product_title: byId.get(product)?.title ?? "",
      variant_title: Offer.nameOf(choice) ?? null,
      thumbnail: byId.get(product)?.thumbnail ?? null,
      sku: sku ?? null,
      before: price ?? null,
      after: proposal === undefined || proposal === "none" ? null : proposal,
    }))
    .toSorted((one, other) =>
      Lines.byTitle(
        { title: `${one.product_title} ${one.variant_title ?? ""}` },
        { title: `${other.product_title} ${other.variant_title ?? ""}` },
      ),
    );
}

async function describeLeaving(
  container: MedusaContainer,
  { Product, Variant }: Records,
): Promise<Array<LeavingProduct>> {
  const ids = Product.flatMap(({ id, proposal }) => (proposal === "leave" ? id : []));
  if (ids.length === 0) {
    return [];
  }
  const products = await findNeeds(container, { id: ids });

  return products
    .map(({ id, title, thumbnail }) => ({
      id,
      title,
      thumbnail,
      variant_count: Variant.filter(({ product }) => product === id).length,
    }))
    .toSorted(Lines.byTitle);
}

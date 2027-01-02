import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, QueryContext } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Content } from "@mze-store/catalog";
import type { Taxes } from "@mze-store/catalog";
import { country } from "@mze-store/territory/spain";
import type { ProvinceCode } from "@mze-store/territory/spain";
import type { ProductInformation, ShopperPrice } from "~/api/admin/catalog/types";
import { readCheckout } from "~/checkout/read-settings";
import { canSell, placesOf, withTax } from "~/checkout/settings";
import { readTaxBook } from "./taxes";

/** Medusa adds the price to a Variant, and not to its type. There is none without a price. */
const Priced = z.array(
  z.object({
    calculated_price: z.object({ calculated_amount: z.number().nullable() }).nullish(),
    options: z.array(z.object({ value: z.string() })).nullish(),
  }),
);

/**
 * What a Shopper pays for a Product in each Service Zone. A zone with more than
 * one tax has an entry for each.
 */
export async function readShopperPrices(
  container: MedusaContainer,
  productId: string,
  taxes: Taxes.TaxClass | undefined,
  currency: string,
  { kind, content }: Pick<ProductInformation, "kind" | "content">,
): Promise<ReadonlyArray<ShopperPrice>> {
  const [book, { response }, { data }] = await Promise.all([
    readTaxBook(container),
    readCheckout(container),
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "variant",
      fields: ["calculated_price.calculated_amount", "options.value"],
      filters: { product_id: productId },
      context: { calculated_price: QueryContext({ currency_code: currency }) },
    }),
  ]);
  const packs = Priced.parse(data).flatMap(({ calculated_price: price, options }) => {
    const amount = price?.calculated_amount;
    const choice = (options ?? []).map(({ value }) => value);
    return amount === null || amount === undefined
      ? []
      : [{ amount, pack: Content.ofVariant(choice, content ?? undefined) }];
  });
  if (packs.length === 0) {
    return [];
  }
  const regions = new Map<string, (typeof book)[number]>(
    book.map((region) => [region.place, region]),
  );

  const taxIn = (province: ProvinceCode): Taxes.Tax | null => {
    if (!canSell(response.untaxed, province)) {
      return null;
    }
    const region = regions.get(province) ?? regions.get(country);
    const standard = region?.rates.find((rate) => rate.is_default);
    const tax = region && taxes?.[region.place];

    return tax ?? { name: standard?.name ?? "No tax", percent: standard?.rate ?? 0 };
  };

  return response.settings.zones.flatMap((zone) =>
    [
      ...Map.groupBy(zone.provinces, (province) => {
        const tax = taxIn(province);
        return tax && `${tax.name} ${tax.percent}`;
      }).values(),
    ].flatMap((provinces) => {
      const tax = provinces[0] ? taxIn(provinces[0]) : null;
      const price = tax && pricesOf(packs, kind, tax);

      return placesOf([zone], provinces).map((place) => ({ place, price }));
    }),
  );
}

interface Pack {
  readonly amount: number;
  readonly pack: Content.Content | undefined;
}

const rangeOf = (prices: ReadonlyArray<number>) => ({
  lowest: Math.min(...prices),
  highest: Math.max(...prices),
});

/** The unit price comes from the price with its tax, because a Shopper compares the two. */
const pricesOf = (
  packs: ReadonlyArray<Pack>,
  kind: Content.Kind | null,
  tax: Taxes.Tax,
): ShopperPrice["price"] => {
  const taxed = packs.map(({ amount, pack }) => ({ price: withTax(amount, tax.percent), pack }));
  const units = taxed.flatMap(({ price, pack }) => {
    const measure = pack && Content.measureOf(pack, kind);
    return measure ? [{ measure, price: Content.priceOf(measure, price, pack) }] : [];
  });
  const [first] = units;
  const isOneMeasure = units.every(({ measure }) => measure.unit === first?.measure.unit);

  return {
    tax,
    ...rangeOf(taxed.map(({ price }) => price)),
    unit:
      first && isOneMeasure
        ? { measure: first.measure, ...rangeOf(units.map(({ price }) => price)) }
        : null,
  };
};

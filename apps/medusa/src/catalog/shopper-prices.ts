import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, QueryContext } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import type { Taxes } from "@mze-store/catalog";
import { country } from "@mze-store/territory/spain";
import type { ProvinceCode } from "@mze-store/territory/spain";
import type { ShopperPrice } from "~/api/admin/catalog/types";
import { readCheckout } from "~/checkout/read-settings";
import { canSell, placesOf, withTax } from "~/checkout/settings";
import { readTaxBook } from "./taxes";

/** Medusa adds this to a Variant, and not to its type. There is none without a price. */
const Priced = z.array(
  z.object({ calculated_price: z.object({ calculated_amount: z.number().nullable() }).nullish() }),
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
): Promise<ReadonlyArray<ShopperPrice>> {
  const [book, { response }, { data }] = await Promise.all([
    readTaxBook(container),
    readCheckout(container),
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "variant",
      fields: ["calculated_price.calculated_amount"],
      filters: { product_id: productId },
      context: { calculated_price: QueryContext({ currency_code: currency }) },
    }),
  ]);
  const amounts = Priced.parse(data).flatMap(
    ({ calculated_price: price }) => price?.calculated_amount ?? [],
  );
  if (amounts.length === 0) {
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
      const price = tax && {
        tax,
        lowest: withTax(Math.min(...amounts), tax.percent),
        highest: withTax(Math.max(...amounts), tax.percent),
      };

      return placesOf([zone], provinces).map((place) => ({ place, price }));
    }),
  );
}

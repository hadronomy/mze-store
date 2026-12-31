import type { CatalogTax } from "@mze-store/odoo-bridge";
import { BigDecimal, Result } from "effect";
import { Price } from "./listing";

/** Six decimals bring 8.45 back exactly once the Province adds its tax. */
const DECIMALS = 6;
const ONE_HUNDRED = BigDecimal.fromStringUnsafe("100");

/**
 * Takes the tax out of an Odoo price. A price of zero is no price.
 *
 * Medusa stores one price without tax, and the Province decides the tax on top
 * of it. Odoo can store a price with the shop's own tax inside. Taking that
 * price as it is would charge tax on tax.
 */
export const withoutTax = (
  price: string,
  taxes: ReadonlyArray<CatalogTax>,
): Result.Result<Price | undefined, string> => {
  const included = taxes.filter((tax) => tax.priceIncluded && tax.amountType !== "group");
  const unusual = included.find(
    (tax) => tax.amountType !== "percent" || (tax.includeBaseAmount && included.length > 1),
  );
  if (unusual) {
    return Result.fail(
      `The tax “${unusual.name}” is inside the price in a way the import cannot take out. Use a percent tax in Odoo.`,
    );
  }

  const percent = BigDecimal.sumAll(included.map((tax) => BigDecimal.fromStringUnsafe(tax.amount)));
  const gross = BigDecimal.multiply(BigDecimal.fromStringUnsafe(price), ONE_HUNDRED);
  const net = BigDecimal.divideUnsafe(gross, BigDecimal.sum(ONE_HUNDRED, percent)).pipe(
    BigDecimal.round({ scale: DECIMALS, mode: "half-from-zero" }),
  );
  if (BigDecimal.isNegative(net)) {
    return Result.fail(`The price ${price} is below zero. Correct it in Odoo.`);
  }

  return Result.succeed(
    BigDecimal.isPositive(net) ? Price.make(BigDecimal.toNumberUnsafe(net)) : undefined,
  );
};

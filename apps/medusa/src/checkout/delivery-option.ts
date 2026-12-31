import { withoutTax } from "./settings";

/** An Operator gives the parcel to the carrier, or to the Shopper in the shop. */
export const MANUAL_FULFILLMENT_PROVIDER = "manual_manual";

export const DELIVERY_TYPE = {
  label: "Delivery",
  description: "A carrier brings it.",
  code: "delivery",
};

interface Price {
  /** With the tax inside. */
  readonly price: number;
  readonly free_from: number | null;
}

/** The prices of a Shipping Option, as Medusa stores them. */
export const storedPrices = (
  { price, free_from: from }: Price,
  percent: number,
  currency_code: string,
) => [
  { currency_code, amount: withoutTax(price, percent) },
  ...(from === null
    ? []
    : [
        {
          currency_code,
          amount: 0,
          // Medusa counts the Products of a Cart with their tax.
          rules: [{ attribute: "item_total", operator: "gte" as const, value: from }],
        },
      ]),
];

/** Medusa offers an option in the shop only with both of these. */
export const storeRules = (isOffered: boolean) => [
  { attribute: "enabled_in_store", operator: "eq" as const, value: String(isOffered) },
  { attribute: "is_return", operator: "eq" as const, value: "false" },
];

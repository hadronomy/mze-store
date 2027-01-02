import type { MedusaRequest } from "@medusajs/framework/http";

/** The kinds of data that not every Operator can see. */
export const PRIVATE_DATA = ["ApiKey", "Customer", "Order", "Payment", "User"] as const;

export type PrivateData = (typeof PRIVATE_DATA)[number];

/**
 * The names of the links that lead to private data. Medusa follows them from any
 * record: `GET /admin/regions?fields=orders.*` lists the Orders of a Region.
 * `access-addresses.spec.ts` compares this list with every link that Medusa knows.
 */
export const PRIVATE_LINKS: ReadonlyMap<string, PrivateData> = new Map(
  Object.entries({
    account_holder: "Payment",
    account_holders: "Payment",
    api_key: "ApiKey",
    api_keys: "ApiKey",
    cart: "Order",
    cart_items: "Order",
    carts: "Order",
    customer: "Customer",
    customers: "Customer",
    order: "Order",
    order_items: "Order",
    orders: "Order",
    payment_collection: "Payment",
    payment_collections: "Payment",
    publishable_api_keys: "ApiKey",
    refunds: "Payment",
    return: "Order",
  } satisfies Record<string, PrivateData>),
);

/**
 * The private data that a request asks for by name. It reads every word of
 * `fields`, so a new way to write a path cannot hide a name.
 */
export const privateDataIn = ({ query }: Pick<MedusaRequest, "query">): ReadonlySet<PrivateData> =>
  new Set(
    (JSON.stringify(query.fields ?? "").match(/\w+/gu) ?? []).flatMap(
      (word) => PRIVATE_LINKS.get(word) ?? [],
    ),
  );

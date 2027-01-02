import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { passOf } from "./guard";
import type { AdminAddress } from "./shop";
import { Shop } from "./shop";

/**
 * The bell is for everybody, and Medusa lists the emails to Shoppers at the same
 * address. An Order shows its own emails.
 */
export function onlyTheBell(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  req.filterableFields.channel = "feed";
  next();
}

/** What the search of the admin can find, and the list where each one lives. */
export const LISTS: ReadonlyMap<string, AdminAddress> = new Map(
  Object.entries({
    campaign: "GET /admin/campaigns",
    customer: "GET /admin/customers",
    customer_group: "GET /admin/customer-groups",
    inventory_item: "GET /admin/inventory-items",
    order: "GET /admin/orders",
    price_list: "GET /admin/price-lists",
    product: "GET /admin/products",
    product_category: "GET /admin/product-categories",
    product_collection: "GET /admin/collections",
    product_tag: "GET /admin/product-tags",
    product_type: "GET /admin/product-types",
    product_variant: "GET /admin/product-variants",
    promotion: "GET /admin/promotions",
    publishable_api_key: "GET /admin/api-keys",
    region: "GET /admin/regions",
    return_reason: "GET /admin/return-reasons",
    sales_channel: "GET /admin/sales-channels",
    secret_api_key: "GET /admin/api-keys",
    shipping_profile: "GET /admin/shipping-profiles",
    stock_location: "GET /admin/stock-locations",
    tax_region: "GET /admin/tax-regions",
    user: "GET /admin/users",
  } satisfies Record<string, AdminAddress>),
);

/** Somebody finds only what they can also see in its list. */
export function onlyWhatTheySee(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  const { role } = passOf(req);
  const wanted = [req.validatedQuery.entity ?? [...LISTS.keys()]].flat();
  const entity = wanted.filter((name) => {
    const list = LISTS.get(String(name));
    return list && Shop.asks(list)?.every(({ id }) => role.includes(id));
  });

  // Medusa reads an empty list as “everything”.
  if (entity.length === 0) {
    res.json({ results: [] });
    return;
  }
  req.validatedQuery.entity = entity;
  next();
}

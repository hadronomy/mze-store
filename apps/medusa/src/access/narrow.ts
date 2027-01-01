import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { passOf } from "./guard";
import { abilitiesFor } from "./shop";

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
export const LISTS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    campaign: "campaigns",
    customer: "customers",
    customer_group: "customer-groups",
    inventory_item: "inventory-items",
    order: "orders",
    price_list: "price-lists",
    product: "products",
    product_category: "product-categories",
    product_collection: "collections",
    product_tag: "product-tags",
    product_type: "product-types",
    product_variant: "product-variants",
    promotion: "promotions",
    publishable_api_key: "api-keys",
    region: "regions",
    return_reason: "return-reasons",
    sales_channel: "sales-channels",
    secret_api_key: "api-keys",
    shipping_profile: "shipping-profiles",
    stock_location: "stock-locations",
    tax_region: "tax-regions",
    user: "users",
  }),
);

/** Somebody finds only what they can also see in its list. */
export function onlyWhatTheySee(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  const { role } = passOf(req);
  const wanted = [req.validatedQuery.entity ?? [...LISTS.keys()]].flat();
  const entity = wanted.filter((name) =>
    abilitiesFor("GET", `/admin/${LISTS.get(String(name))}`)?.every(({ id }) => role.includes(id)),
  );

  // Medusa reads an empty list as “everything”.
  if (entity.length === 0) {
    res.json({ results: [] });
    return;
  }
  req.validatedQuery.entity = entity;
  next();
}

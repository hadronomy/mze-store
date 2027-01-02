import { abilitiesFor } from "../../access/shop";
import type { AbilityId } from "../../access/shop";

interface Page {
  /** The address in the menu of the admin. */
  readonly to: string;
  /**
   * What the page is for, as a request. Whoever may not send it has no use for the
   * page, so the same list of Abilities guards the server and draws the menu.
   */
  readonly request: readonly ["GET" | "POST", string];
}

/** The pages that the Access page shows when it says what a group sees. */
export const MENU = [
  { to: "/orders", label: "Orders", request: ["GET", "/admin/orders"] },
  { to: "/parcels", label: "Parcels", isInside: true, request: ["GET", "/admin/parcels"] },
  { to: "/products", label: "Products", request: ["GET", "/admin/products"] },
  { to: "/catalog", label: "Catalog", isInside: true, request: ["GET", "/admin/catalog"] },
  {
    to: "/supplier-brands",
    label: "Supplier Brands",
    isInside: true,
    request: ["POST", "/admin/supplier-brands/brand"],
  },
  { to: "/inventory", label: "Inventory", request: ["GET", "/admin/inventory-items"] },
  { to: "/customers", label: "Customers", request: ["GET", "/admin/customers"] },
  { to: "/promotions", label: "Promotions", request: ["GET", "/admin/promotions"] },
  { to: "/price-lists", label: "Price Lists", request: ["GET", "/admin/price-lists"] },
  {
    to: "/settings/checkout",
    label: "Shipping & checkout",
    isInside: true,
    request: ["GET", "/admin/checkout"],
  },
  {
    to: "/settings/carriers",
    label: "Carriers",
    isInside: true,
    request: ["GET", "/admin/carriers/accounts"],
  },
  { to: "/settings/odoo", label: "Odoo", isInside: true, request: ["GET", "/admin/odoo"] },
  { to: "/settings/access", label: "Access", isInside: true, request: ["GET", "/admin/access"] },
  {
    to: "/settings/erasures",
    label: "Erasures",
    isInside: true,
    request: ["GET", "/admin/erasures"],
  },
] as const satisfies ReadonlyArray<Page & { label: string; isInside?: true }>;

/** Every page that can be closed. A page that is not here is for everybody. */
export const PAGES: ReadonlyArray<Page> = [
  ...MENU,
  { to: "/collections", request: ["GET", "/admin/collections"] },
  { to: "/categories", request: ["GET", "/admin/product-categories"] },
  { to: "/product-options", request: ["GET", "/admin/product-options"] },
  { to: "/reservations", request: ["GET", "/admin/reservations"] },
  { to: "/customer-groups", request: ["GET", "/admin/customer-groups"] },
  { to: "/campaigns", request: ["GET", "/admin/campaigns"] },
  { to: "/settings/store", request: ["POST", "/admin/stores/store"] },
  { to: "/settings/users", request: ["GET", "/admin/users/user"] },
  { to: "/settings/regions", request: ["POST", "/admin/regions"] },
  { to: "/settings/tax-regions", request: ["GET", "/admin/tax-regions"] },
  { to: "/settings/tax-rate-history", request: ["GET", "/admin/tax-rate-changes"] },
  { to: "/settings/return-reasons", request: ["POST", "/admin/return-reasons"] },
  { to: "/settings/refund-reasons", request: ["POST", "/admin/refund-reasons"] },
  { to: "/settings/sales-channels", request: ["POST", "/admin/sales-channels"] },
  { to: "/settings/product-types", request: ["POST", "/admin/product-types"] },
  { to: "/settings/product-tags", request: ["POST", "/admin/product-tags"] },
  { to: "/settings/locations", request: ["POST", "/admin/stock-locations"] },
  { to: "/settings/translations", request: ["POST", "/admin/translations/batch"] },
  { to: "/settings/publishable-api-keys", request: ["GET", "/admin/api-keys"] },
  { to: "/settings/secret-api-keys", request: ["GET", "/admin/api-keys"] },
  { to: "/settings/workflows", request: ["GET", "/admin/workflows-executions"] },
  { to: "/settings/events", request: ["GET", "/admin/events/summary"] },
  { to: "/settings/search", request: ["POST", "/admin/search-indexes/index/reindex"] },
];

/** Whether these Abilities are enough for a page. An address that no Ability opens is for the owners. */
export const canOpen = (
  { request: [method, address] }: Page,
  held: ReadonlyArray<AbilityId>,
  isOwner: boolean,
): boolean => abilitiesFor(method, address)?.every(({ id }) => held.includes(id)) ?? isOwner;

/** The pages that this person cannot use. */
export const closedPages = (
  held: ReadonlyArray<AbilityId>,
  isOwner: boolean,
): ReadonlyArray<string> =>
  PAGES.flatMap((page) => (canOpen(page, held, isOwner) ? [] : [page.to]));

import { Ability, Access } from "@mze-store/access";

/**
 * What every Operator can do. These pages have no private data: they are the facts
 * of the shop that the other pages need, such as its currencies and its places.
 */
const enter = Ability.make("shop.enter", {
  title: "Use the admin",
  did: "used the admin",
  opens: [
    "GET /admin/users/me",
    "POST /admin/users/me",
    "GET /admin/access/me",
    "GET /admin/access/proof",
    "GET /admin/access/proof/callback",
    "POST /admin/access/look",
    "GET /admin/cloud/announcements",
    "GET /admin/currencies/*",
    "GET /admin/feature-flags",
    "GET /admin/fulfillment-providers/*",
    "GET /admin/layouts/*",
    "GET /admin/locales/*",
    "GET /admin/modules",
    "GET /admin/notifications",
    "GET /admin/plugins",
    "GET /admin/price-preferences/*",
    "GET /admin/property-labels/*",
    "GET /admin/refund-reasons/*",
    "GET /admin/regions/*",
    "GET /admin/return-reasons/*",
    "GET /admin/sales-channels/*",
    "GET /admin/search",
    "GET /admin/search-indexes",
    "GET /admin/shipping-option-types/*",
    "GET /admin/shipping-options/*",
    "GET /admin/shipping-profiles/*",
    "GET /admin/stock-locations/*",
    "GET /admin/stores/*",
  ],
});

const seeOrders = Ability.make("orders.see", {
  title: "See Orders",
  did: "looked at an Order",
  opens: [
    "GET /admin/orders/*",
    "GET /admin/draft-orders/*",
    "GET /admin/returns/*",
    "GET /admin/claims/*",
    "GET /admin/exchanges/*",
    "GET /admin/payments/*",
    "GET /admin/handovers/*",
    "GET /admin/parcels",
    "GET /admin/carriers",
  ],
  shows: ["Order", "Customer", "Payment"],
});

const prepareOrders = Ability.make("orders.prepare", {
  title: "Prepare and hand over",
  did: "prepared a Parcel",
  opens: [
    "POST /admin/orders/:id/fulfillments/*",
    "POST /admin/orders/:id/emails",
    "POST /admin/handovers/*",
    "POST /admin/parcels/*",
    "DELETE /admin/parcels/:id",
  ],
  needs: [seeOrders],
});

const changeOrders = Ability.make("orders.change", {
  title: "Change an Order",
  did: "changed an Order",
  opens: [
    "POST /admin/orders/:id",
    "POST /admin/orders/:id/archive",
    "POST /admin/orders/:id/complete",
    "POST /admin/orders/:id/transfer/*",
    "POST /admin/order-changes/*",
    "POST /admin/order-edits/*",
    "DELETE /admin/order-edits/*",
    "POST /admin/draft-orders/*",
    "DELETE /admin/draft-orders/*",
    "POST /admin/returns/*",
    "DELETE /admin/returns/*",
    "POST /admin/claims/*",
    "DELETE /admin/claims/*",
    "POST /admin/exchanges/*",
    "DELETE /admin/exchanges/*",
  ],
  needs: [seeOrders],
});

/** Medusa gives the whole payment back when an Operator cancels a paid Order. */
const giveMoneyBack = Ability.make("orders.refund", {
  title: "Cancel, or give money back",
  did: "gave money back",
  opens: [
    "POST /admin/orders/:id/cancel",
    "POST /admin/orders/:id/credit-lines",
    "POST /admin/orders/:id/payment-sessions/authorize",
    "POST /admin/payments/*",
    "POST /admin/payment-collections/*",
    "DELETE /admin/payment-collections/*",
  ],
  needs: [changeOrders],
  proof: "15 minutes",
});

const seeProducts = Ability.make("products.see", {
  title: "See Products",
  did: "looked at a Product",
  opens: [
    "GET /admin/products/*",
    "GET /admin/product-variants",
    "GET /admin/product-categories/*",
    "GET /admin/product-options/*",
    "GET /admin/product-tags/*",
    "GET /admin/product-types/*",
    "GET /admin/collections/*",
    "GET /admin/inventory-items/*",
    "GET /admin/reservations/*",
    "GET /admin/catalog/information",
    "GET /admin/catalog/products/*",
    "GET /admin/supplier-brands",
    "GET /admin/translations/*",
    "GET /admin/uploads/*",
  ],
});

const writeProducts = Ability.make("products.write", {
  title: "Write texts, add pictures",
  did: "wrote about a Product",
  opens: [
    "POST /admin/products/:id",
    "POST /admin/products/:id/images/*",
    "POST /admin/products/:id/variants/:variant_id/images/*",
    "POST /admin/product-categories/*",
    "DELETE /admin/product-categories/*",
    "POST /admin/product-tags/*",
    "DELETE /admin/product-tags/*",
    "POST /admin/product-types/*",
    "DELETE /admin/product-types/*",
    "POST /admin/collections/*",
    "DELETE /admin/collections/*",
    "POST /admin/catalog/information",
    "POST /admin/translations/batch",
    "POST /admin/uploads/*",
    "DELETE /admin/uploads/*",
  ],
  needs: [seeProducts],
});

const publishProducts = Ability.make("products.publish", {
  title: "Publish and take down",
  did: "published or took down a Product",
  opens: ["POST /admin/products/:id {status}", "POST /admin/catalog/publishing"],
  needs: [writeProducts],
});

/** Odoo makes the Products and their prices. This is for the few that it does not know. */
const makeProducts = Ability.make("products.make", {
  title: "Make Products, change prices",
  did: "changed a Product or a price",
  opens: [
    "POST /admin/products/*",
    "DELETE /admin/products/*",
    "POST /admin/products/:id {variants}",
    "POST /admin/products/:id {options}",
    "POST /admin/product-options/*",
    "DELETE /admin/product-options/*",
    "POST /admin/inventory-items/*",
    "DELETE /admin/inventory-items/*",
    "POST /admin/reservations/*",
    "DELETE /admin/reservations/*",
    "GET /admin/price-lists/*",
    "POST /admin/price-lists/*",
    "DELETE /admin/price-lists/*",
  ],
  needs: [publishProducts],
});

const seeImport = Ability.make("import.see", {
  title: "See what an import changes",
  did: "looked at the import",
  opens: ["GET /admin/catalog/*", "GET /admin/users"],
  // The log of the imports can be filtered by the Operator who started them.
  shows: ["User"],
  needs: [seeProducts],
});

const runImport = Ability.make("import.run", {
  title: "Import, and undo it",
  did: "imported from Odoo",
  opens: ["POST /admin/catalog/imports/*"],
  needs: [seeImport],
});

const ruleImport = Ability.make("import.rules", {
  title: "Attribute roles, Supplier Brands",
  did: "changed how the import works",
  opens: ["POST /admin/catalog/roles", "POST /admin/supplier-brands/*"],
  needs: [seeImport],
});

const seeCheckout = Ability.make("checkout.see", {
  title: "See prices and hours",
  did: "looked at the checkout",
  opens: [
    "GET /admin/checkout/*",
    "GET /admin/fulfillment-sets/*",
    "GET /admin/carriers/accounts",
    "GET /admin/carriers/rules",
  ],
});

const pauseCheckout = Ability.make("checkout.pause", {
  title: "Pause new Orders",
  did: "paused or started new Orders",
  opens: ["POST /admin/checkout/pause"],
  needs: [seeCheckout],
});

const changeCheckout = Ability.make("checkout.change", {
  title: "Change prices, hours and who brings it",
  did: "changed the checkout",
  opens: [
    "POST /admin/checkout",
    "POST /admin/carriers/rules/*",
    "POST /admin/fulfillment-sets/*",
    "DELETE /admin/fulfillment-sets/*",
    "POST /admin/shipping-options/*",
    "DELETE /admin/shipping-options/*",
    "POST /admin/shipping-option-types/*",
    "DELETE /admin/shipping-option-types/*",
    "POST /admin/shipping-profiles/*",
    "DELETE /admin/shipping-profiles/*",
    "POST /admin/stock-locations/*",
    "DELETE /admin/stock-locations/*",
  ],
  needs: [pauseCheckout],
});

/** Who connects another account sends the Parcels of the shop with the contract of somebody else. */
const connectCarriers = Ability.make("checkout.carriers", {
  title: "Connect Carriers",
  did: "changed the account with a Carrier",
  opens: ["POST /admin/carriers/accounts/*", "DELETE /admin/carriers/accounts/*"],
  needs: [seeCheckout],
  proof: "15 minutes",
});

const seeCustomers = Ability.make("customers.see", {
  title: "See Customers and their Orders",
  did: "looked at a Customer",
  opens: ["GET /admin/customers/*", "GET /admin/customer-groups/*", "GET /admin/erasures"],
  shows: ["Customer", "Order"],
});

const correctCustomers = Ability.make("customers.correct", {
  title: "Correct their data",
  did: "corrected a Customer",
  opens: [
    "POST /admin/customers/*",
    "DELETE /admin/customers/:id/addresses/*",
    "POST /admin/customer-groups/*",
    "DELETE /admin/customer-groups/*",
  ],
  needs: [seeCustomers],
});

const helpAccounts = Ability.make("customers.devices", {
  title: "Close devices, remove ways in",
  did: "closed a device or a way in",
  opens: ["DELETE /admin/customers/:id/account/*"],
  needs: [seeCustomers],
});

/** The mailbox is the key of an Account, so this can give an Account away. */
const moveAccounts = Ability.make("customers.email", {
  title: "Move an Account to a new email",
  did: "asked for a new email",
  opens: ["POST /admin/customers/:id/account/move"],
  needs: [correctCustomers, helpAccounts],
  proof: "15 minutes",
});

const exportCustomers = Ability.make("customers.export", {
  title: "Export private data",
  did: "exported private data",
  opens: [
    "POST /admin/customers/export",
    "POST /admin/orders/export",
    "POST /admin/customers/:id/data",
  ],
  needs: [seeCustomers],
  proof: "15 minutes",
});

/** It waits three days, and a letter can stop it. Nothing else brings a person back. */
const erasePeople = Ability.make("customers.erase", {
  title: "Forget a person",
  did: "asked to forget a person, or stopped it",
  opens: ["POST /admin/customers/:id/erasure", "DELETE /admin/customers/:id/erasure"],
  needs: [seeCustomers],
  proof: "15 minutes",
});

/** The file is closed, and the key is offline. It still leaves the shop with a whole person inside. */
const takeCopies = Ability.make("customers.sealed", {
  title: "Take a Sealed Copy, for a judge",
  did: "took a Sealed Copy",
  opens: ["POST /admin/erasures/:id/copy"],
  needs: [seeCustomers],
  proof: "15 minutes",
});

const seePromotions = Ability.make("promotions.see", {
  title: "See promotions",
  did: "looked at a promotion",
  opens: ["GET /admin/promotions/*", "GET /admin/campaigns/*"],
});

const changePromotions = Ability.make("promotions.change", {
  title: "Make and change promotions",
  did: "changed a promotion",
  opens: [
    "POST /admin/promotions/*",
    "DELETE /admin/promotions/*",
    "POST /admin/campaigns/*",
    "DELETE /admin/campaigns/*",
  ],
  needs: [seePromotions],
});

const seeOdoo = Ability.make("odoo.see", {
  title: "See what waits and why",
  did: "looked at Odoo",
  opens: ["GET /admin/odoo/*"],
});

const controlOdoo = Ability.make("odoo.control", {
  title: "Try again, change the stock rules",
  did: "changed the work with Odoo",
  opens: ["POST /admin/odoo/*", "POST /admin/orders/:id/odoo"],
  needs: [seeOdoo],
});

const changeShop = Ability.make("settings.shop", {
  title: "Taxes, Regions, sales channels",
  did: "changed a setting of the shop",
  opens: [
    "GET /admin/tax-rates/*",
    "POST /admin/tax-rates/*",
    "DELETE /admin/tax-rates/*",
    "GET /admin/tax-regions/*",
    "POST /admin/tax-regions/*",
    "DELETE /admin/tax-regions/*",
    "GET /admin/tax-providers",
    "GET /admin/tax-rate-changes",
    "POST /admin/regions/*",
    "DELETE /admin/regions/*",
    "POST /admin/sales-channels/*",
    "DELETE /admin/sales-channels/*",
    "POST /admin/stores/*",
    "POST /admin/price-preferences/*",
    "DELETE /admin/price-preferences/*",
    "POST /admin/refund-reasons/*",
    "DELETE /admin/refund-reasons/*",
    "POST /admin/return-reasons/*",
    "DELETE /admin/return-reasons/*",
  ],
});

/** Who can do what. Its page, and the functions that save it, are the only way to change access. */
export const changeAccess = Ability.make("settings.access", {
  title: "People, groups and keys",
  did: "changed who can do what",
  opens: [
    "GET /admin/access/*",
    "POST /admin/access/*",
    "DELETE /admin/access/*",
    "GET /admin/users/*",
    "GET /admin/api-keys/*",
  ],
  shows: ["User", "ApiKey"],
  proof: "15 minutes",
  // One minute of it is enough to keep it for ever.
  canLend: false,
});

const Everybody = Access.make({ Shop: [enter] });

/** Everything that an Operator Group or a Program can have, in the order of the Access page. */
export const Shop = Access.make({
  Orders: [seeOrders, prepareOrders, changeOrders, giveMoneyBack],
  Products: [seeProducts, writeProducts, publishProducts, makeProducts],
  "Import from Odoo": [seeImport, runImport, ruleImport],
  "Shipping & checkout": [seeCheckout, pauseCheckout, changeCheckout, connectCarriers],
  Customers: [
    seeCustomers,
    correctCustomers,
    helpAccounts,
    moveAccounts,
    exportCustomers,
    erasePeople,
    takeCopies,
  ],
  Promotions: [seePromotions, changePromotions],
  Odoo: [seeOdoo, controlOdoo],
  Settings: [changeShop, changeAccess],
});

export type AbilityId = Access.IdIn<typeof Shop>;

/**
 * The Abilities that a request needs. An empty list is for everybody who can sign
 * in, and nothing at all means that only the owners may use the address.
 */
export const abilitiesFor = (
  method: string,
  path: string,
  fields?: ReadonlyArray<string>,
): ReadonlyArray<Ability.Ability<AbilityId>> | undefined => {
  if (Everybody.asks(method, path).length > 0) {
    return [];
  }
  const asked = Shop.asks(method, path, fields);
  return asked.length > 0 ? asked : undefined;
};

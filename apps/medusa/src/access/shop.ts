import type { HttpTypes } from "@medusajs/framework/types";
import { Ability, Access, Route } from "@mze-store/access";
import * as Admin from "./admin.gen";
import {
  access,
  apiKeys,
  auditLogs,
  campaigns,
  carriers,
  catalog,
  checkout,
  claims,
  cloud,
  collections,
  currencies,
  customerGroups,
  customers,
  draftOrders,
  erasures,
  events,
  exchanges,
  featureFlags,
  fulfillmentProviders,
  fulfillmentSets,
  fulfillments,
  handovers,
  index,
  inventoryItems,
  invites,
  layouts,
  locales,
  modules,
  notifications,
  odoo,
  orderChanges,
  orderEdits,
  orders,
  parcels,
  paymentCollections,
  payments,
  plugins,
  priceLists,
  pricePreferences,
  productCategories,
  productOptions,
  productTags,
  productTypes,
  productVariants,
  products,
  promotions,
  propertyLabels,
  refundReasons,
  regions,
  reservations,
  returnReasons,
  returns,
  salesChannels,
  search,
  searchIndexes,
  shippingOptionTypes,
  shippingOptions,
  shippingProfiles,
  stockLocations,
  stores,
  supplierBrands,
  taxProviders,
  taxRateChanges,
  taxRates,
  taxRegions,
  translations,
  uploads,
  users,
  views,
  workflowsExecutions,
} from "./admin.gen";
import { PRIVATE_DATA } from "./private-data";

/** What the texts and the pictures of a Product are, among everything that can change in it. */
const TEXTS = [
  "POST /:id",
  "POST /:id/images/:image_id/variants/batch",
  "POST /:id/variants/:variant_id/images/batch",
] as const;

/** The form of a Product sends everything at once, so some of its fields have their own Ability. */
const aProductWith = <const Field extends keyof HttpTypes.AdminUpdateProduct>(
  ...fields: ReadonlyArray<Field>
) => products.pick(["POST /:id"]).sending(...fields);

const seeOrders = Ability.make("orders.see", {
  title: "See Orders",
  did: "looked at an Order",
  opens: [
    Route.reads(orders, draftOrders, returns, claims, exchanges, payments),
    Route.reads(handovers, parcels),
    carriers.pick(["GET /"]),
  ],
  shows: ["Order", "Customer", "Payment"],
});

const prepareOrders = Ability.make("orders.prepare", {
  title: "Prepare and hand over",
  did: "prepared a Parcel",
  opens: [
    Route.writes(handovers, parcels),
    orders.under("/:id/fulfillments"),
    orders.pick(["POST /:id/emails"]),
  ],
  needs: [seeOrders],
});

const changeOrders = Ability.make("orders.change", {
  title: "Change an Order",
  did: "changed an Order",
  opens: [
    Route.writes(draftOrders, orderChanges, orderEdits, returns, claims, exchanges),
    orders.pick(["POST /:id", "POST /:id/archive", "POST /:id/complete"]),
    orders.under("/:id/transfer"),
  ],
  needs: [seeOrders],
});

/** Medusa gives the whole payment back when an Operator cancels a paid Order. */
const giveMoneyBack = Ability.make("orders.refund", {
  title: "Cancel, or give money back",
  did: "gave money back",
  opens: [
    Route.writes(payments, paymentCollections),
    orders.pick(["POST /:id/cancel", "POST /:id/credit-lines"]),
    orders.under("/:id/payment-sessions"),
  ],
  needs: [changeOrders],
  proof: "15 minutes",
});

const seeProducts = Ability.make("products.see", {
  title: "See Products",
  did: "looked at a Product",
  opens: [
    Route.reads(products, productVariants, productOptions, inventoryItems, reservations),
    Route.reads(productCategories, productTags, productTypes, collections),
    Route.reads(supplierBrands, translations, uploads),
    catalog.pick(["GET /information", "GET /products/:id"]),
    // It changes nothing. The file has what the list of Products shows.
    products.pick(["POST /export"]),
  ],
});

const writeProducts = Ability.make("products.write", {
  title: "Write texts, add pictures",
  did: "wrote about a Product",
  opens: [
    Route.writes(productCategories, productTags, productTypes, collections, uploads),
    products.pick(TEXTS),
    catalog.pick(["POST /information"]),
    translations.pick(["POST /batch"]),
  ],
  needs: [seeProducts],
});

const publishProducts = Ability.make("products.publish", {
  title: "Publish and take down",
  did: "published or took down a Product",
  opens: [aProductWith("status"), catalog.pick(["POST /publishing"])],
  needs: [writeProducts],
});

/** Odoo makes the Products and their prices. This is for the few that it does not know. */
const makeProducts = Ability.make("products.make", {
  title: "Make Products, change prices",
  did: "changed a Product or a price",
  opens: [
    Route.writes(products.omit([...TEXTS, "POST /export"])),
    aProductWith("variants", "option_ids"),
    Route.writes(productOptions, inventoryItems, reservations),
    priceLists,
  ],
  needs: [publishProducts],
});

const seeImport = Ability.make("import.see", {
  title: "See what an import changes",
  did: "looked at the import",
  opens: [
    Route.reads(catalog.omit(["GET /information", "GET /products/:id"])),
    users.pick(["GET /"]),
  ],
  // The log of the imports can be filtered by the Operator who started them.
  shows: ["User"],
  needs: [seeProducts],
});

const runImport = Ability.make("import.run", {
  title: "Import, and undo it",
  did: "imported from Odoo",
  opens: [Route.writes(catalog.under("/imports"))],
  needs: [seeImport],
});

const ruleImport = Ability.make("import.rules", {
  title: "Attribute roles, Supplier Brands",
  did: "changed how the import works",
  opens: [catalog.pick(["POST /roles"]), Route.writes(supplierBrands)],
  needs: [seeImport],
});

const seeCheckout = Ability.make("checkout.see", {
  title: "See prices and hours",
  did: "looked at the checkout",
  opens: [Route.reads(checkout, fulfillmentSets), carriers.pick(["GET /accounts", "GET /rules"])],
});

const pauseCheckout = Ability.make("checkout.pause", {
  title: "Pause new Orders",
  did: "paused or started new Orders",
  opens: [checkout.pick(["POST /pause"])],
  needs: [seeCheckout],
});

const changeCheckout = Ability.make("checkout.change", {
  title: "Change prices, hours and who brings it",
  did: "changed the checkout",
  opens: [
    checkout.pick(["POST /"]),
    carriers.pick(["POST /rules/:zone"]),
    Route.writes(fulfillmentSets, shippingOptions, shippingOptionTypes, shippingProfiles),
    Route.writes(stockLocations),
  ],
  needs: [pauseCheckout],
});

/** Who connects another account sends the Parcels of the shop with the contract of somebody else. */
const connectCarriers = Ability.make("checkout.carriers", {
  title: "Connect Carriers",
  did: "changed the account with a Carrier",
  opens: [Route.writes(carriers.under("/accounts"))],
  needs: [seeCheckout],
  proof: "15 minutes",
});

const seeCustomers = Ability.make("customers.see", {
  title: "See Customers and their Orders",
  did: "looked at a Customer",
  opens: [Route.reads(customers, customerGroups, erasures)],
  shows: ["Customer", "Order"],
});

const correctCustomers = Ability.make("customers.correct", {
  title: "Correct their data",
  did: "corrected a Customer",
  opens: [
    Route.writes(customerGroups, customers.under("/:id/addresses")),
    customers.pick(["POST /", "POST /:id", "POST /:id/customer-groups"]),
  ],
  needs: [seeCustomers],
});

const helpAccounts = Ability.make("customers.devices", {
  title: "Close devices, remove ways in",
  did: "closed a device or a way in",
  opens: [Route.writes(customers.under("/:id/account").omit(["POST /:id/account/move"]))],
  needs: [seeCustomers],
});

/** The mailbox is the key of an Account, so this can give an Account away. */
const moveAccounts = Ability.make("customers.email", {
  title: "Move an Account to a new email",
  did: "asked for a new email",
  opens: [customers.pick(["POST /:id/account/move"])],
  needs: [correctCustomers, helpAccounts],
  proof: "15 minutes",
});

const exportCustomers = Ability.make("customers.export", {
  title: "Export private data",
  did: "exported private data",
  opens: [customers.pick(["POST /export", "POST /:id/data"]), orders.pick(["POST /export"])],
  needs: [seeCustomers],
  proof: "15 minutes",
});

/** It waits three days, and a letter can stop it. Nothing else brings a person back. */
const erasePeople = Ability.make("customers.erase", {
  title: "Forget a person",
  did: "asked to forget a person, or stopped it",
  opens: [Route.writes(customers.under("/:id/erasure"))],
  needs: [seeCustomers],
  proof: "15 minutes",
});

/** The file is closed, and the key is offline. It still leaves the shop with a whole person inside. */
const takeCopies = Ability.make("customers.sealed", {
  title: "Take a Sealed Copy, for a judge",
  did: "took a Sealed Copy",
  opens: [Route.writes(erasures)],
  needs: [seeCustomers],
  proof: "15 minutes",
});

const seePromotions = Ability.make("promotions.see", {
  title: "See promotions",
  did: "looked at a promotion",
  opens: [Route.reads(promotions, campaigns)],
});

const changePromotions = Ability.make("promotions.change", {
  title: "Make and change promotions",
  did: "changed a promotion",
  opens: [Route.writes(promotions, campaigns)],
  needs: [seePromotions],
});

const seeOdoo = Ability.make("odoo.see", {
  title: "See what waits and why",
  did: "looked at Odoo",
  opens: [Route.reads(odoo)],
});

const controlOdoo = Ability.make("odoo.control", {
  title: "Try again, change the stock rules",
  did: "changed the work with Odoo",
  opens: [Route.writes(odoo), orders.pick(["POST /:id/odoo"])],
  needs: [seeOdoo],
});

const changeShop = Ability.make("settings.shop", {
  title: "Taxes, Regions, sales channels",
  did: "changed a setting of the shop",
  opens: [
    taxRates,
    taxRegions,
    taxProviders,
    taxRateChanges,
    Route.writes(regions, salesChannels, stores, pricePreferences, refundReasons, returnReasons),
  ],
});

/** What somebody asks and does about their own access. */
const MINE = ["GET /me", "POST /look", "GET /proof", "GET /proof/callback"] as const;

/** Who can do what. Its page, and the functions that save it, are the only way to change access. */
export const changeAccess = Ability.make("settings.access", {
  title: "People, groups and keys",
  did: "changed who can do what",
  opens: [access.omit(MINE), Route.reads(apiKeys), Route.reads(users.omit(["GET /", "GET /me"]))],
  shows: ["User", "ApiKey"],
  proof: "15 minutes",
  // One minute of it is enough to keep it for ever.
  canLend: false,
});

/**
 * Who owns each address of the admin API. An address that is not in the map, or not
 * in this list, does not compile. The areas are in the order of the Access page.
 */
export const Shop = Access.make(Admin, {
  // These have no private data: they are the facts of the shop that every page needs,
  // such as its currencies and its places, and what somebody knows about themselves.
  everybody: [
    Route.reads(currencies, regions, salesChannels, stores, pricePreferences, locales),
    Route.reads(shippingOptions, shippingOptionTypes, shippingProfiles, stockLocations),
    Route.reads(fulfillmentProviders, refundReasons, returnReasons),
    Route.reads(featureFlags, layouts, modules, plugins, propertyLabels, search, searchIndexes),
    access.pick(MINE),
    users.pick(["GET /me", "POST /me"]),
    notifications.pick(["GET /"]),
    cloud.pick(["GET /announcements"]),
  ],
  areas: {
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
  },
  onlyOwners: [
    auditLogs,
    events,
    fulfillments,
    index,
    invites,
    views,
    workflowsExecutions,
    Route.writes(apiKeys, layouts, propertyLabels, searchIndexes, users.omit(["POST /me"])),
    cloud.omit(["GET /announcements"]),
    customers.pick(["DELETE /:id"]),
    notifications.pick(["GET /:id"]),
    translations.pick(["POST /settings/batch"]),
  ],
  privateData: PRIVATE_DATA,
});

/** An address of the admin API, as the map has it: `GET /admin/orders/:id`. */
export type AdminAddress = Route.AddressIn<(typeof Admin)[keyof typeof Admin]>;

export type AbilityId = Access.IdIn<typeof Shop>;

// `vp run --filter medusa map` writes this file. Who may use an address is in `shop.ts`.

import { Route } from "@mze-store/access";

export const access = Route.group("/admin/access", [
  "GET /",
  "POST /",
  "GET /activity",
  "POST /loans",
  "DELETE /loans/:id",
  "POST /look",
  "GET /me",
  "POST /programs",
  "DELETE /programs/:id",
  "POST /programs/:id",
  "GET /proof",
  "GET /proof/callback",
  "POST /undo",
]);

export const apiKeys = Route.group("/admin/api-keys", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/revoke",
  "POST /:id/sales-channels",
]);

export const auditLogs = Route.group("/admin/audit-logs", [
  "GET /",
  "GET /:id",
]);

export const campaigns = Route.group("/admin/campaigns", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/promotions",
]);

export const carriers = Route.group("/admin/carriers", [
  "GET /",
  "GET /accounts",
  "DELETE /accounts/:id",
  "POST /accounts/:id",
  "GET /rules",
  "POST /rules/:zone",
]);

export const catalog = Route.group("/admin/catalog", [
  "GET /",
  "GET /imports",
  "POST /imports",
  "GET /imports/:id",
  "POST /imports/:id/undo",
  "GET /imports/latest",
  "GET /information",
  "POST /information",
  "GET /preview",
  "GET /products/:id",
  "POST /publishing",
  "POST /roles",
]);

export const checkout = Route.group("/admin/checkout", [
  "GET /",
  "POST /",
  "POST /pause",
  "GET /status",
]);

export const claims = Route.group("/admin/claims", [
  "GET /",
  "POST /",
  "GET /:id",
  "POST /:id/cancel",
  "POST /:id/claim-items",
  "DELETE /:id/claim-items/:action_id",
  "POST /:id/claim-items/:action_id",
  "POST /:id/inbound/items",
  "DELETE /:id/inbound/items/:action_id",
  "POST /:id/inbound/items/:action_id",
  "POST /:id/inbound/shipping-method",
  "DELETE /:id/inbound/shipping-method/:action_id",
  "POST /:id/inbound/shipping-method/:action_id",
  "POST /:id/outbound/items",
  "DELETE /:id/outbound/items/:action_id",
  "POST /:id/outbound/items/:action_id",
  "POST /:id/outbound/shipping-method",
  "DELETE /:id/outbound/shipping-method/:action_id",
  "POST /:id/outbound/shipping-method/:action_id",
  "DELETE /:id/request",
  "POST /:id/request",
]);

export const cloud = Route.group("/admin/cloud", [
  "GET /announcement-preferences",
  "POST /announcement-preferences",
  "GET /announcements",
]);

export const collections = Route.group("/admin/collections", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/products",
]);

export const currencies = Route.group("/admin/currencies", [
  "GET /",
  "GET /:code",
]);

export const customerGroups = Route.group("/admin/customer-groups", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/customers",
]);

export const customers = Route.group("/admin/customers", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "GET /:id/account",
  "DELETE /:id/account/devices",
  "DELETE /:id/account/devices/:device_id",
  "DELETE /:id/account/move",
  "POST /:id/account/move",
  "DELETE /:id/account/ways/:way_id",
  "GET /:id/addresses",
  "POST /:id/addresses",
  "DELETE /:id/addresses/:address_id",
  "GET /:id/addresses/:address_id",
  "POST /:id/addresses/:address_id",
  "POST /:id/customer-groups",
  "POST /:id/data",
  "DELETE /:id/erasure",
  "GET /:id/erasure",
  "POST /:id/erasure",
  "POST /export",
]);

export const draftOrders = Route.group("/admin/draft-orders", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/convert-to-order",
  "DELETE /:id/edit",
  "POST /:id/edit",
  "POST /:id/edit/confirm",
  "POST /:id/edit/items",
  "DELETE /:id/edit/items/:action_id",
  "POST /:id/edit/items/:action_id",
  "POST /:id/edit/items/item/:item_id",
  "DELETE /:id/edit/promotions",
  "POST /:id/edit/promotions",
  "POST /:id/edit/request",
  "POST /:id/edit/shipping-methods",
  "DELETE /:id/edit/shipping-methods/:action_id",
  "POST /:id/edit/shipping-methods/:action_id",
  "DELETE /:id/edit/shipping-methods/method/:method_id",
  "POST /:id/edit/shipping-methods/method/:method_id",
]);

export const erasures = Route.group("/admin/erasures", [
  "GET /",
  "POST /:id/copy",
]);

export const events = Route.group("/admin/events", [
  "GET /delivered",
  "GET /delivered/:id",
  "GET /delivered/:id/payload",
  "GET /failed",
  "GET /failed/:id",
  "GET /failed/:id/payload",
  "POST /failed/discard",
  "POST /failed/retry",
  "POST /failed/retry/preview",
  "GET /queue",
  "GET /subscribers",
  "GET /summary",
]);

export const exchanges = Route.group("/admin/exchanges", [
  "GET /",
  "POST /",
  "GET /:id",
  "POST /:id/cancel",
  "POST /:id/inbound/items",
  "DELETE /:id/inbound/items/:action_id",
  "POST /:id/inbound/items/:action_id",
  "POST /:id/inbound/shipping-method",
  "DELETE /:id/inbound/shipping-method/:action_id",
  "POST /:id/inbound/shipping-method/:action_id",
  "POST /:id/outbound/items",
  "DELETE /:id/outbound/items/:action_id",
  "POST /:id/outbound/items/:action_id",
  "POST /:id/outbound/shipping-method",
  "DELETE /:id/outbound/shipping-method/:action_id",
  "POST /:id/outbound/shipping-method/:action_id",
  "DELETE /:id/request",
  "POST /:id/request",
]);

export const featureFlags = Route.group("/admin/feature-flags", [
  "GET /",
]);

export const fulfillmentProviders = Route.group("/admin/fulfillment-providers", [
  "GET /",
  "GET /:id/options",
]);

export const fulfillmentSets = Route.group("/admin/fulfillment-sets", [
  "DELETE /:id",
  "POST /:id/service-zones",
  "DELETE /:id/service-zones/:zone_id",
  "GET /:id/service-zones/:zone_id",
  "POST /:id/service-zones/:zone_id",
]);

export const fulfillments = Route.group("/admin/fulfillments", [
  "POST /",
  "POST /:id/cancel",
  "POST /:id/shipment",
]);

export const handovers = Route.group("/admin/handovers", [
  "GET /:id",
  "POST /:id",
]);

export const index = Route.group("/admin/index", [
  "GET /details",
  "POST /sync",
]);

export const inventoryItems = Route.group("/admin/inventory-items", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "GET /:id/location-levels",
  "POST /:id/location-levels",
  "DELETE /:id/location-levels/:location_id",
  "POST /:id/location-levels/:location_id",
  "POST /:id/location-levels/batch",
  "POST /export",
  "POST /location-levels/batch",
]);

export const invites = Route.group("/admin/invites", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id/resend",
  "POST /accept",
]);

export const layouts = Route.group("/admin/layouts", [
  "DELETE /:zone/configuration",
  "GET /:zone/configuration",
  "POST /:zone/configuration",
  "GET /configurations",
]);

export const locales = Route.group("/admin/locales", [
  "GET /",
  "GET /:code",
]);

export const modules = Route.group("/admin/modules", [
  "GET /",
]);

export const notifications = Route.group("/admin/notifications", [
  "GET /",
  "GET /:id",
]);

export const odoo = Route.group("/admin/odoo", [
  "GET /",
  "POST /",
  "POST /stock",
]);

export const orderChanges = Route.group("/admin/order-changes", [
  "POST /:id",
]);

export const orderEdits = Route.group("/admin/order-edits", [
  "POST /",
  "DELETE /:id",
  "POST /:id/confirm",
  "POST /:id/items",
  "DELETE /:id/items/:action_id",
  "POST /:id/items/:action_id",
  "POST /:id/items/item/:item_id",
  "POST /:id/request",
  "POST /:id/shipping-method",
  "DELETE /:id/shipping-method/:action_id",
  "POST /:id/shipping-method/:action_id",
]);

export const orders = Route.group("/admin/orders", [
  "GET /",
  "GET /:id",
  "POST /:id",
  "POST /:id/archive",
  "POST /:id/cancel",
  "GET /:id/changes",
  "POST /:id/complete",
  "POST /:id/credit-lines",
  "GET /:id/emails",
  "POST /:id/emails",
  "POST /:id/fulfillments",
  "POST /:id/fulfillments/:fulfillment_id/cancel",
  "POST /:id/fulfillments/:fulfillment_id/mark-as-delivered",
  "POST /:id/fulfillments/:fulfillment_id/shipments",
  "GET /:id/invoices/:record_id",
  "GET /:id/line-items",
  "GET /:id/odoo",
  "POST /:id/odoo",
  "GET /:id/parcels",
  "POST /:id/payment-sessions/authorize",
  "GET /:id/preview",
  "GET /:id/shipping-options",
  "POST /:id/transfer",
  "POST /:id/transfer/cancel",
  "POST /:id/transfer/guest",
  "POST /export",
]);

export const parcels = Route.group("/admin/parcels", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "POST /:id",
  "POST /:id/label",
  "POST /arrived",
  "POST /taken",
]);

export const paymentCollections = Route.group("/admin/payment-collections", [
  "POST /",
  "DELETE /:id",
  "POST /:id/mark-as-paid",
  "POST /:id/payment-sessions",
]);

export const payments = Route.group("/admin/payments", [
  "GET /",
  "GET /:id",
  "POST /:id/capture",
  "POST /:id/refund",
  "GET /payment-providers",
]);

export const plugins = Route.group("/admin/plugins", [
  "GET /",
]);

export const priceLists = Route.group("/admin/price-lists", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "GET /:id/prices",
  "POST /:id/prices/batch",
  "POST /:id/products",
]);

export const pricePreferences = Route.group("/admin/price-preferences", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const productCategories = Route.group("/admin/product-categories", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/products",
]);

export const productOptions = Route.group("/admin/product-options", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "GET /:id/values",
  "DELETE /:id/values/:value_id",
  "GET /:id/values/:value_id",
  "POST /:id/values/:value_id",
]);

export const productTags = Route.group("/admin/product-tags", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const productTypes = Route.group("/admin/product-types", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const productVariants = Route.group("/admin/product-variants", [
  "GET /",
]);

export const products = Route.group("/admin/products", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/images/:image_id/variants/batch",
  "GET /:id/options",
  "POST /:id/options/batch",
  "GET /:id/variants",
  "POST /:id/variants",
  "DELETE /:id/variants/:variant_id",
  "GET /:id/variants/:variant_id",
  "POST /:id/variants/:variant_id",
  "GET /:id/variants/:variant_id/images",
  "POST /:id/variants/:variant_id/images/batch",
  "POST /:id/variants/:variant_id/inventory-items",
  "DELETE /:id/variants/:variant_id/inventory-items/:inventory_item_id",
  "POST /:id/variants/:variant_id/inventory-items/:inventory_item_id",
  "POST /:id/variants/batch",
  "POST /:id/variants/inventory-items/batch",
  "POST /batch",
  "POST /export",
  "POST /import",
  "POST /import/:transaction_id/confirm",
  "POST /imports",
  "POST /imports/:transaction_id/confirm",
]);

export const promotions = Route.group("/admin/promotions", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "GET /:id/:rule_type",
  "POST /:id/buy-rules/batch",
  "POST /:id/rules/batch",
  "POST /:id/target-rules/batch",
  "GET /rule-attribute-options/:rule_type",
  "GET /rule-value-options/:rule_type/:rule_attribute_id",
]);

export const propertyLabels = Route.group("/admin/property-labels", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /batch",
]);

export const refundReasons = Route.group("/admin/refund-reasons", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const regions = Route.group("/admin/regions", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const reservations = Route.group("/admin/reservations", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const returnReasons = Route.group("/admin/return-reasons", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const returns = Route.group("/admin/returns", [
  "GET /",
  "POST /",
  "GET /:id",
  "POST /:id",
  "POST /:id/cancel",
  "POST /:id/dismiss-items",
  "DELETE /:id/dismiss-items/:action_id",
  "POST /:id/dismiss-items/:action_id",
  "DELETE /:id/receive",
  "POST /:id/receive",
  "POST /:id/receive-items",
  "DELETE /:id/receive-items/:action_id",
  "POST /:id/receive-items/:action_id",
  "POST /:id/receive/confirm",
  "DELETE /:id/request",
  "POST /:id/request",
  "POST /:id/request-items",
  "DELETE /:id/request-items/:action_id",
  "POST /:id/request-items/:action_id",
  "POST /:id/shipping-method",
  "DELETE /:id/shipping-method/:action_id",
  "POST /:id/shipping-method/:action_id",
]);

export const salesChannels = Route.group("/admin/sales-channels", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/products",
]);

export const search = Route.group("/admin/search", [
  "GET /",
]);

export const searchIndexes = Route.group("/admin/search-indexes", [
  "GET /",
  "DELETE /:id",
  "POST /:id/reindex",
]);

export const shippingOptionTypes = Route.group("/admin/shipping-option-types", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const shippingOptions = Route.group("/admin/shipping-options", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/rules/batch",
]);

export const shippingProfiles = Route.group("/admin/shipping-profiles", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const stockLocations = Route.group("/admin/stock-locations", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/fulfillment-providers",
  "POST /:id/fulfillment-sets",
  "POST /:id/sales-channels",
]);

export const stores = Route.group("/admin/stores", [
  "GET /",
  "GET /:id",
  "POST /:id",
]);

export const supplierBrands = Route.group("/admin/supplier-brands", [
  "GET /",
  "POST /:id",
]);

export const taxProviders = Route.group("/admin/tax-providers", [
  "GET /",
]);

export const taxRateChanges = Route.group("/admin/tax-rate-changes", [
  "GET /",
]);

export const taxRates = Route.group("/admin/tax-rates", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "POST /:id/rules",
  "DELETE /:id/rules/:rule_id",
]);

export const taxRegions = Route.group("/admin/tax-regions", [
  "GET /",
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
]);

export const translations = Route.group("/admin/translations", [
  "GET /",
  "POST /batch",
  "GET /entities",
  "GET /settings",
  "POST /settings/batch",
  "GET /statistics",
]);

export const uploads = Route.group("/admin/uploads", [
  "POST /",
  "DELETE /:id",
  "GET /:id",
  "POST /presigned-urls",
]);

export const users = Route.group("/admin/users", [
  "GET /",
  "DELETE /:id",
  "GET /:id",
  "POST /:id",
  "GET /:id/auth-providers",
  "POST /:id/reset-password",
  "DELETE /:id/roles",
  "GET /:id/roles",
  "POST /:id/roles",
  "DELETE /:id/roles/:role_id",
  "GET /me",
  "POST /me",
]);

export const views = Route.group("/admin/views", [
  "GET /:entity/columns",
  "GET /:entity/configurations",
  "POST /:entity/configurations",
  "DELETE /:entity/configurations/:id",
  "GET /:entity/configurations/:id",
  "POST /:entity/configurations/:id",
  "GET /:entity/configurations/active",
  "POST /:entity/configurations/active",
  "GET /entities",
]);

export const workflowsExecutions = Route.group("/admin/workflows-executions", [
  "GET /",
  "GET /:id",
  "GET /:workflow_id/:transaction_id",
  "GET /:workflow_id/:transaction_id/subscribe",
  "POST /:workflow_id/cancel",
  "POST /:workflow_id/compensation/retry",
  "POST /:workflow_id/run",
  "POST /:workflow_id/steps/failure",
  "POST /:workflow_id/steps/success",
  "GET /:workflow_id/subscribe",
]);

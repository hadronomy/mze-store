import {
  configureStoreSearch,
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework/http";
import { noteSignIn } from "~/access/activity";
import { guard } from "~/access/guard";
import { onlyTheBell, onlyWhatTheySee } from "~/access/narrow";
import { onlyPocketId } from "~/access/scim";
import {
  ChangeProgramSchema,
  LendSchema,
  LookSchema,
  MakeProgramSchema,
  SavePolicySchema,
  UndoPolicySchema,
} from "~/api/admin/access/schema";
import { refuseDeletionByHand, refuseEmailByHand } from "~/api/admin/customers/by-hand";
import { MoveAccountSchema } from "~/api/admin/customers/[id]/account/schema";
import { AskErasureSchema } from "~/api/admin/customers/[id]/erasure/schema";
import { refuseKeyByHand } from "~/api/admin/api-keys/by-hand";
import {
  CatalogLogQuerySchema,
  StartCatalogImportSchema,
} from "~/api/admin/catalog/imports/schema";
import { EditInformationSchema } from "~/api/admin/catalog/information/schema";
import { refuseInviteByHand, refuseRemovalByHand } from "~/api/admin/users/by-hand";
import { PublishSchema } from "~/api/admin/catalog/publishing/schema";
import { SaveAttributeRolesSchema } from "~/api/admin/catalog/roles/schema";
import { SaveAccountSchema } from "~/api/admin/carriers/accounts/[id]/schema";
import { ChooseCarrierSchema } from "~/api/admin/carriers/rules/[zone]/schema";
import { SavePauseSchema } from "~/api/admin/checkout/pause/schema";
import { SaveCheckoutSchema } from "~/api/admin/checkout/schema";
import { refuseWholeCountry } from "~/api/admin/fulfillment-sets/whole-country";
import { refuseStockByHand } from "~/api/admin/inventory-items/by-hand";
import { KeepBackSchema, SwitchAutomaticSchema } from "~/api/admin/odoo/schema";
import { SendOrderEmailSchema } from "~/api/admin/orders/[id]/emails/schema";
import { TryAgainSchema } from "~/api/admin/orders/[id]/odoo/schema";
import { ChangeLabelSchema, PackSchema, ParcelIdsSchema, SheetSchema } from "~/parcels/schema";
import { SaveMakerSchema } from "~/api/admin/supplier-brands/schema";
import { leavePayment } from "~/api/store/carts/leave-payment";
import { EnterShopSchema } from "~/api/store/auth/session/schema";
import { refuseUnreadyCart } from "~/api/store/payment-collections/ready";
import { CatalogFilterSchema } from "~/api/admin/catalog/schema";
import { TaxRateChangeListQuerySchema } from "~/modules/tax-rate-audit/schema";

export default defineMiddlewares({
  routes: [
    // Without a method, Medusa runs it before all the others. It must see every request.
    { matcher: "/admin", middlewares: [guard] },
    { matcher: "/scim/v2", middlewares: [onlyPocketId] },
    { matcher: "/auth/session", methods: ["POST"], middlewares: [noteSignIn] },
    { matcher: "/admin/customers/:id", methods: ["POST"], middlewares: [refuseEmailByHand] },
    { matcher: "/admin/customers/:id", methods: ["DELETE"], middlewares: [refuseDeletionByHand] },
    {
      matcher: "/admin/customers/:id/account/move",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(MoveAccountSchema)],
    },
    {
      matcher: "/admin/customers/:id/erasure",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(AskErasureSchema)],
    },
    { matcher: "/admin/invites", methods: ["POST"], middlewares: [refuseInviteByHand] },
    { matcher: "/admin/users/:id", methods: ["DELETE"], middlewares: [refuseRemovalByHand] },
    { matcher: "/admin/api-keys", methods: ["POST"], middlewares: [refuseKeyByHand] },
    ...(
      [
        ["/admin/access", SavePolicySchema],
        ["/admin/access/undo", UndoPolicySchema],
        ["/admin/access/look", LookSchema],
        ["/admin/access/loans", LendSchema],
        ["/admin/access/programs", MakeProgramSchema],
        ["/admin/access/programs/:id", ChangeProgramSchema],
      ] as const
    ).map(([matcher, schema]) => ({
      matcher,
      methods: ["POST" as const],
      middlewares: [validateAndTransformBody(schema)],
    })),
    ...(
      [
        ["/admin/carriers/accounts/:id", SaveAccountSchema],
        ["/admin/carriers/rules/:zone", ChooseCarrierSchema],
        ["/admin/parcels", PackSchema],
        ["/admin/parcels/taken", ParcelIdsSchema],
        ["/admin/parcels/arrived", ParcelIdsSchema],
        ["/admin/parcels/:id", ChangeLabelSchema],
        ["/admin/parcels/:id/label", SheetSchema],
      ] as const
    ).map(([matcher, schema]) => ({
      matcher,
      methods: ["POST" as const],
      middlewares: [validateAndTransformBody(schema)],
    })),
    { matcher: "/admin/notifications", methods: ["GET"], middlewares: [onlyTheBell] },
    { matcher: "/admin/search", methods: ["GET"], middlewares: [onlyWhatTheySee] },
    {
      matcher: "/admin/catalog/publishing",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(PublishSchema)],
    },
    {
      matcher: "/admin/checkout/pause",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(SavePauseSchema)],
    },
    {
      matcher: "/store/auth/session",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(EnterShopSchema)],
    },
    {
      matcher: "/store/search",
      middlewares: [configureStoreSearch({ allowed_indexes: { product: true } })],
    },
    {
      matcher: "/store/payment-collections/:id/payment-sessions",
      methods: ["POST"],
      middlewares: [refuseUnreadyCart],
    },
    ...["/store/carts/:id/line-items", "/store/carts/:id/line-items/:line_id"].map((matcher) => ({
      matcher,
      methods: ["POST" as const, "DELETE" as const],
      middlewares: [leavePayment],
    })),
    ...[
      "/admin/fulfillment-sets/:id/service-zones",
      "/admin/fulfillment-sets/:id/service-zones/:zone_id",
    ].map((matcher) => ({
      matcher,
      methods: ["POST" as const],
      middlewares: [refuseWholeCountry],
    })),
    ...[
      "/admin/inventory-items/location-levels/batch",
      "/admin/inventory-items/:id/location-levels",
      "/admin/inventory-items/:id/location-levels/batch",
      "/admin/inventory-items/:id/location-levels/:location_id",
    ].map((matcher) => ({
      matcher,
      methods: ["POST" as const, "DELETE" as const],
      middlewares: [refuseStockByHand],
    })),
    {
      matcher: "/admin/checkout",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(SaveCheckoutSchema)],
    },
    ...["/admin/catalog", "/admin/catalog/imports/:id"].map((matcher) => ({
      matcher,
      methods: ["GET" as const],
      middlewares: [validateAndTransformQuery(CatalogFilterSchema, {})],
    })),
    {
      matcher: "/admin/catalog/imports",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(StartCatalogImportSchema)],
    },
    {
      matcher: "/admin/catalog/roles",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(SaveAttributeRolesSchema)],
    },
    {
      matcher: "/admin/catalog/information",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(EditInformationSchema)],
    },
    {
      matcher: "/admin/supplier-brands/:id",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(SaveMakerSchema)],
    },
    {
      matcher: "/admin/catalog/imports",
      methods: ["GET"],
      middlewares: [validateAndTransformQuery(CatalogLogQuerySchema, {})],
    },
    {
      matcher: "/admin/odoo",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(SwitchAutomaticSchema)],
    },
    {
      matcher: "/admin/odoo/stock",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(KeepBackSchema)],
    },
    {
      matcher: "/admin/orders/:id/emails",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(SendOrderEmailSchema)],
    },
    {
      matcher: "/admin/orders/:id/odoo",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(TryAgainSchema)],
    },
    {
      matcher: "/admin/tax-rate-changes",
      methods: ["GET"],
      middlewares: [validateAndTransformQuery(TaxRateChangeListQuerySchema, {})],
    },
  ],
});

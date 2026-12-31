import {
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework/http";
import {
  CatalogLogQuerySchema,
  StartCatalogImportSchema,
} from "~/api/admin/catalog/imports/schema";
import { SendOrderEmailSchema } from "~/api/admin/orders/[id]/emails/schema";
import { refuseUnreadyCart } from "~/api/store/payment-collections/ready";
import { CatalogFilterSchema } from "~/api/admin/catalog/schema";
import { TaxRateChangeListQuerySchema } from "~/modules/tax-rate-audit/schema";

export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/payment-collections/:id/payment-sessions",
      methods: ["POST"],
      middlewares: [refuseUnreadyCart],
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
      matcher: "/admin/catalog/imports",
      methods: ["GET"],
      middlewares: [validateAndTransformQuery(CatalogLogQuerySchema, {})],
    },
    {
      matcher: "/admin/orders/:id/emails",
      methods: ["POST"],
      middlewares: [validateAndTransformBody(SendOrderEmailSchema)],
    },
    {
      matcher: "/admin/tax-rate-changes",
      methods: ["GET"],
      middlewares: [validateAndTransformQuery(TaxRateChangeListQuerySchema, {})],
    },
  ],
});

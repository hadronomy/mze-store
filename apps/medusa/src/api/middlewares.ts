import {
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework/http";
import {
  CatalogLogQuerySchema,
  StartCatalogImportSchema,
} from "~/api/admin/catalog/imports/schema";
import { CatalogFilterSchema } from "~/api/admin/catalog/schema";
import { TaxRateChangeListQuerySchema } from "~/modules/tax-rate-audit/schema";

export default defineMiddlewares({
  routes: [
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
      matcher: "/admin/tax-rate-changes",
      methods: ["GET"],
      middlewares: [validateAndTransformQuery(TaxRateChangeListQuerySchema, {})],
    },
  ],
});

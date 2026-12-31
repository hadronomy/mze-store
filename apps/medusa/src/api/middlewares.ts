import {
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework/http";
import {
  CatalogLogQuerySchema,
  StartCatalogImportSchema,
} from "~/api/admin/catalog/imports/schema";
import { TaxRateChangeListQuerySchema } from "~/modules/tax-rate-audit/schema";

export default defineMiddlewares({
  routes: [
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

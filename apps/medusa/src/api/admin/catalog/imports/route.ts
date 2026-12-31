import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import { describeImports } from "~/catalog/log";
import type { LogResponse, StartedImportResponse } from "~/api/admin/catalog/types";
import type { CatalogLogQuery, StartCatalogImport } from "./schema";
import { importCatalogWorkflow } from "~/workflows/import-catalog";

/**
 * Starts an import in the background. A second request returns the import that
 * runs already. With `approve`, the import also uses the prices that waited.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<StartCatalogImport>,
  res: MedusaResponse<StartedImportResponse>,
): Promise<void> {
  const { result } = await importCatalogWorkflow(req.scope).run({
    input: {
      operatorId: req.auth_context.actor_id,
      approve: req.validatedBody.approve,
      undoes: null,
    },
  });

  res.status(202).json({ catalog_import: { id: result.id } });
}

const MOST_PRODUCTS = 20;
const MOST_MATCHES = 100;

/** The log: what each import changed, the newest first. `q` finds Products by name. */
export async function GET(
  req: AuthenticatedMedusaRequest<never, CatalogLogQuery>,
  res: MedusaResponse<LogResponse>,
): Promise<void> {
  const { q, product_id: productId, limit, offset } = req.validatedQuery;
  const productIds = q ? await findProducts(req.scope, q) : productId && [productId];
  const [stored, count] = await req.scope
    .resolve<CatalogModuleService>(CATALOG_MODULE)
    .listLog({ ...(productIds ? { productIds } : null), limit, offset });

  res.status(200).json({
    catalog_imports: await describeImports(req.scope, stored, {
      ...(productIds ? { productIds } : null),
      products: MOST_PRODUCTS,
    }),
    count,
    limit,
    offset,
  });
}

async function findProducts(container: MedusaContainer, q: string) {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: ["id"],
    filters: { q },
    pagination: { take: MOST_MATCHES },
  });

  return data.map(({ id }) => id);
}

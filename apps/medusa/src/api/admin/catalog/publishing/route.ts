import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ProductStatus } from "@medusajs/framework/utils";
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows";
import type { Publish } from "./schema";

/**
 * Publishes many Products together. The batch address of Medusa does the same, and
 * can also delete Products and change prices, so it needs a much larger Ability.
 */
export async function POST(
  req: MedusaRequest<Publish>,
  res: MedusaResponse<{ readonly published: number }>,
): Promise<void> {
  const { product_ids: ids } = req.validatedBody;
  await updateProductsWorkflow(req.scope).run({
    input: { products: ids.map((id) => ({ id, status: ProductStatus.PUBLISHED })) },
  });

  res.json({ published: ids.length });
}

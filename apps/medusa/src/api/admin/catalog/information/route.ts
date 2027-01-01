import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { editInformation } from "~/catalog/edit-information";
import type { EditInformation } from "./schema";

/** Saves what an Operator decided about some Products. */
export async function POST(
  req: AuthenticatedMedusaRequest<EditInformation>,
  res: MedusaResponse<{ readonly saved: number }>,
): Promise<void> {
  const { products } = req.validatedBody;
  await editInformation(req.scope, products);

  res.status(200).json({ saved: products.length });
}

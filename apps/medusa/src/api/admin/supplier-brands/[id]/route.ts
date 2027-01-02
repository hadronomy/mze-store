import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { SaveMaker } from "~/api/admin/supplier-brands/schema";
import { saveMakerWorkflow } from "~/workflows/save-product-information";

/** Saves who answers for the Products of a Supplier Brand. */
export async function POST(
  req: AuthenticatedMedusaRequest<SaveMaker>,
  res: MedusaResponse<{ readonly id: string }>,
): Promise<void> {
  const id = req.params["id"] ?? "";
  await saveMakerWorkflow(req.scope).run({ input: { id, ...req.validatedBody } });

  res.status(200).json({ id });
}

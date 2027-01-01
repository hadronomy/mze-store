import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { SheetResponse } from "~/api/admin/catalog/types";
import { editInformation } from "~/catalog/edit-information";
import { readSheet } from "~/catalog/sheet";
import type { EditInformation } from "./schema";

/** The facts of every Product, to fill many of them in one place. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<SheetResponse>,
): Promise<void> {
  res.status(200).json(await readSheet(req.scope));
}

/** Saves what an Operator decided about some Products. */
export async function POST(
  req: AuthenticatedMedusaRequest<EditInformation>,
  res: MedusaResponse<{ readonly saved: number }>,
): Promise<void> {
  const { products } = req.validatedBody;
  await editInformation(req.scope, products);

  res.status(200).json({ saved: products.length });
}

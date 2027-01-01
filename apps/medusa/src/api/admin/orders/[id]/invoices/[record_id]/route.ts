import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { fileNameOf } from "~/email/invoice";
import { readInvoice } from "~/invoice/read";
import { renderInvoice } from "~/invoice/render";

/** An Invoice or a credit note as a PDF, drawn now from what Odoo says now. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
  const { orderId, invoice } = await readInvoice(req.scope, req.params["record_id"] ?? "");
  if (orderId !== req.params["id"]) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This Order does not have that Invoice.");
  }

  res
    .setHeader("Content-Type", "application/pdf")
    .setHeader("Content-Disposition", `inline; filename="${fileNameOf(invoice)}"`)
    .setHeader("Cache-Control", "private, no-store")
    .send(Buffer.from(await renderInvoice(invoice)));
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { writeDataCopy } from "~/erasure/data-copy";

/**
 * The copy that a person can ask for (article 15 of the GDPR). An Operator sends it.
 *
 * It is a POST, because a GET never asks for the passkey again.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const now = new Date();
  const copy = await writeDataCopy(req.scope, req.params["id"] ?? "", now);
  res
    .set({
      "Content-Disposition": `attachment; filename="tus-datos-${now.toISOString().slice(0, 10)}.html"`,
      "Cache-Control": "no-store",
    })
    .type("html")
    .send(copy);
}

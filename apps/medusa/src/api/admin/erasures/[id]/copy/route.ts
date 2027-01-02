import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";

/**
 * The Sealed Copy, for a judge who asks. Only the offline key opens it.
 *
 * It is a POST, because a GET never asks for the passkey again.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const key = req.params["id"] ?? "";
  const [copy] = await req.scope
    .resolve<ErasureModuleService>(ERASURE_MODULE)
    .listSealedCopies({ key });
  if (!copy) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "There is no Sealed Copy any more.");
  }
  res
    .set({
      "Content-Disposition": `attachment; filename="${copy.id}.age"`,
      "Cache-Control": "no-store",
    })
    .type("application/octet-stream")
    .send(copy.content);
}

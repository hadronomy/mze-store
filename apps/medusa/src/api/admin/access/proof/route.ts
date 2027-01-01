import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { keepAttempt } from "~/access/session";
import { atMedusa, pocketId } from "~/pocket-id";

/** The admin opens this in a small window when an Ability asks for the passkey again. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  if (!pocketId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This shop has no Pocket ID.");
  }
  const { location, attempt } = await pocketId.ask({
    redirectUri: atMedusa("/admin/access/proof/callback"),
    again: true,
  });
  keepAttempt(req, attempt);
  res.redirect(location);
}

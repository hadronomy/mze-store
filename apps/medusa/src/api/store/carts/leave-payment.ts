import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { releaseReservationWorkflow } from "~/workflows/reservations";

/**
 * Closes the payment before the Shopper changes what is in the Cart.
 *
 * The payment is for the old content, and the pieces that the shop keeps for
 * this Cart would look like pieces of somebody else.
 */
export async function leavePayment(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): Promise<void> {
  await releaseReservationWorkflow(req.scope).run({ input: req.params["id"] ?? "" });

  next();
}

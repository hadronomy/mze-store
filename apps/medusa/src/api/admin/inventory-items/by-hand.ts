import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

/** Refuses a stock number that somebody types. The next Stock Reading would replace it, and until then the shop could sell a piece that is not there. */
export function refuseStockByHand(
  _req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  next(
    new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Nothing was saved. The stock comes from Odoo. Change it there, and the shop follows by itself.",
    ),
  );
}

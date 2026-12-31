import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readPause } from "~/checkout/pause";

export interface StoreCheckoutResponse {
  readonly checkout: {
    /** Nobody can start a payment while the shop is not open for Orders. */
    readonly is_open: boolean;
    /** The first day with Orders again, as `2027-01-07`, when the shop knows it. */
    readonly reopens_on: string | null;
  };
}

/** Tells the storefront about a pause, so that a Shopper reads it before they fill a form. */
export async function GET(
  req: MedusaRequest,
  res: MedusaResponse<StoreCheckoutResponse>,
): Promise<void> {
  const { pause } = await readPause(req.scope);

  res.json({ checkout: { is_open: pause === null, reopens_on: pause?.until ?? null } });
}

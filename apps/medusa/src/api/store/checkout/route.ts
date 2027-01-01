import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { ProvinceCode } from "@mze-store/territory/spain";
import { readPause } from "~/checkout/pause";
import { readUntaxed } from "~/checkout/untaxed";

export interface StoreCheckoutResponse {
  readonly checkout: {
    /** Nobody can start a payment while the shop is not open for Orders. */
    readonly is_open: boolean;
    /** The first day with Orders again, as `2027-01-07`, when the shop knows it. */
    readonly reopens_on: string | null;
    /** A payment for a delivery to one of these is refused, because the shop does not know its tax. */
    readonly no_delivery_to: ReadonlyArray<ProvinceCode>;
  };
}

/** Tells the storefront what the checkout refuses, so that a Shopper reads it before they fill a form. */
export async function GET(
  req: MedusaRequest,
  res: MedusaResponse<StoreCheckoutResponse>,
): Promise<void> {
  const [{ pause }, untaxed] = await Promise.all([readPause(req.scope), readUntaxed(req.scope)]);

  res.json({
    checkout: {
      is_open: pause === null,
      reopens_on: pause?.until ?? null,
      no_delivery_to: untaxed.map(({ province }) => province),
    },
  });
}

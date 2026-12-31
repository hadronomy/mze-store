import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { refuseDuringPause } from "~/checkout/pause";
import { refuseUnready } from "~/checkout/readiness";

/** Refuses a payment that could not end in an Order. The Shopper learns it before they pay, and not after. */
export async function refuseUnreadyCart(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): Promise<void> {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart_payment_collection",
    fields: ["cart_id"],
    filters: { payment_collection_id: req.params["id"] ?? "" },
  });
  // An Order can have a payment collection of its own, without a Cart.
  const cartId = data[0]?.cart_id;
  if (cartId) {
    await refuseDuringPause(req.scope);
    await refuseUnready(req.scope, cartId);
  }

  next();
}

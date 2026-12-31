import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { confirmationsOf } from "~/email/sent";
import { sendOrderConfirmationWorkflow } from "~/workflows/send-order-confirmation";
import type { OrderConfirmation, OrderConfirmationResponse } from "./types";

const STATE = {
  pending: "sending",
  success: "sent",
  failure: "failed",
} as const satisfies Record<string, OrderConfirmation["state"]>;

const latestOf = async (
  container: MedusaContainer,
  orderId: string,
): Promise<OrderConfirmation> => {
  const [latest] = await confirmationsOf(container, orderId);

  return latest
    ? { state: STATE[latest.status], to: latest.to, at: new Date(latest.created_at).toISOString() }
    : { state: "none", to: null, at: null };
};

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<OrderConfirmationResponse>,
): Promise<void> {
  res.json({ order_confirmation: await latestOf(req.scope, req.params["id"] ?? "") });
}

/** Sends one more email, to the address that the Order has now. */
export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<OrderConfirmationResponse>,
): Promise<void> {
  const orderId = req.params["id"] ?? "";
  await sendOrderConfirmationWorkflow(req.scope).run({ input: { orderId, again: true } });

  res.json({ order_confirmation: await latestOf(req.scope, orderId) });
}

import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readCheckout } from "~/checkout/read-settings";
import type { CheckoutSettingsResponse } from "~/checkout/settings";
import { saveCheckoutSettingsWorkflow } from "~/workflows/save-checkout-settings";
import type { SaveCheckout } from "./schema";

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<CheckoutSettingsResponse>,
): Promise<void> {
  res.json((await readCheckout(req.scope)).response);
}

/** Replaces the settings that the Operator saw with the ones they want. */
export async function POST(
  req: AuthenticatedMedusaRequest<SaveCheckout>,
  res: MedusaResponse<CheckoutSettingsResponse>,
): Promise<void> {
  await saveCheckoutSettingsWorkflow(req.scope).run({ input: req.validatedBody });

  res.json((await readCheckout(req.scope)).response);
}

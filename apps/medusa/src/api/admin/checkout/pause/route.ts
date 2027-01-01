import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readCheckout } from "~/checkout/read-settings";
import type { CheckoutSettingsResponse } from "~/checkout/settings";
import { savePauseWorkflow } from "~/workflows/save-pause";
import type { SavePause } from "./schema";

/** Stops new Orders, or starts them again, without the right to change a price. */
export async function POST(
  req: MedusaRequest<SavePause>,
  res: MedusaResponse<CheckoutSettingsResponse>,
): Promise<void> {
  await savePauseWorkflow(req.scope).run({ input: req.validatedBody });

  res.json((await readCheckout(req.scope)).response);
}

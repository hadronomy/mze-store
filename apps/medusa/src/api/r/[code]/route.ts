import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

/**
 * Leads the code of a pickup to its page in the admin.
 *
 * Anybody can open this, so it answers the same for every code and looks up
 * nothing. The admin asks for a sign-in before it shows an Order.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { data: code } = z.ulid().safeParse(req.params["code"]?.toUpperCase());
  if (!code) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This is not the code of a pickup.");
  }
  const { admin } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE);

  res.redirect(`${admin.path ?? "/app"}/handover/ful_${code}`);
}

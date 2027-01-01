import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, generateJwtToken } from "@medusajs/framework/utils";
import { readProof } from "~/account/proof";
import type { EnterShop } from "~/api/store/auth/session/schema";
import { enterShopWorkflow } from "~/workflows/enter-shop";

/** Nobody can take a token back, so it is short. A new one costs the Storefront one request. */
const LIFETIME_SECONDS = 15 * 60;

export interface StoreAuthSessionResponse {
  /** Acts as the Customer. It stays in the Storefront server, and never goes to a browser. */
  readonly token: string;
  readonly expires_in: number;
  /** How many Guest Orders the Account got right now. */
  readonly claimed_orders: number;
}

/** The Token Exchange: the Account service proves who the Shopper is, and commerce alone signs. */
export async function POST(
  req: MedusaRequest<EnterShop>,
  res: MedusaResponse<StoreAuthSessionResponse>,
): Promise<void> {
  const account = await readProof(req.validatedBody.proof);
  const {
    result: { identityId, customerId, claimed },
  } = await enterShopWorkflow(req.scope).run({ input: account });
  const { http } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig;

  res.json({
    token: generateJwtToken(
      {
        actor_id: customerId,
        actor_type: "customer",
        auth_identity_id: identityId,
        app_metadata: { customer_id: customerId },
      },
      { secret: http.jwtSecret, expiresIn: LIFETIME_SECONDS, jwtOptions: http.jwtOptions },
    ),
    expires_in: LIFETIME_SECONDS,
    claimed_orders: claimed,
  });
}

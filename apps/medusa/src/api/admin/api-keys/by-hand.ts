import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

const SecretKey = z.looseObject({ type: z.literal("secret") });

/** Refuses a secret key without Abilities. It can do nothing, and nobody would know why. */
export function refuseKeyByHand(
  { body }: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  next(
    SecretKey.safeParse(body).success
      ? new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "No key was made. Make it on the Access page, where you choose what it can do.",
        )
      : undefined,
  );
}

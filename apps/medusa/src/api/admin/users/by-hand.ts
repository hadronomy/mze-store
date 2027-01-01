import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { passwordSignIn } from "~/access/password";
import { ACCESS_MODULE } from "~/modules/access";

/** Refuses an invitation while the Operators come from Pocket ID. The person who accepts it would have a password, and no group. */
export function refuseInviteByHand(
  _req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  next(
    passwordSignIn.isOpen
      ? undefined
      : new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Nobody was invited. Add the person in Pocket ID, and they are here a moment later.",
        ),
  );
}

/** Refuses to remove a person who comes from Pocket ID. They would stay there, and Pocket ID would still show them as a member of the shop. */
export async function refuseRemovalByHand(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): Promise<void> {
  const [person] = await req.scope
    .resolve(ACCESS_MODULE)
    .listAccessOperators({ user_id: req.params["id"] ?? "" }, { take: 1 });
  next(
    person &&
      new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Nobody was removed. Remove the person in Pocket ID, and their access here ends at once.",
      ),
  );
}

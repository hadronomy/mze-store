import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

const Sent = z.looseObject({ email: z.string() });

/** Refuses a new email for a Customer with an Account. The Account would put the old one back at the next visit. */
export async function refuseEmailByHand(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): Promise<void> {
  const sent = Sent.safeParse(req.body).data;
  const [customer] = sent
    ? await req.scope
        .resolve(Modules.CUSTOMER)
        .listCustomers({ id: req.params["id"] ?? "", has_account: true })
    : [];
  next(
    customer && customer.email !== sent?.email
      ? new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Nothing was saved. This email belongs to the Account. Correct it on the Account card.",
        )
      : undefined,
  );
}

/** Refuses the button of Medusa. It hides a Customer, and the name and the email stay in the database. */
export function refuseDeletionByHand(
  _req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  next(
    new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Nothing was deleted. To forget a person, use Erase on the Personal data card.",
    ),
  );
}

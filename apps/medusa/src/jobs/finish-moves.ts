import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { finishMoves } from "~/account/service";
import { messageOf } from "~/workflows/error-message";
import { followAccountWorkflow } from "~/workflows/enter-shop";

/** Ends the moves of Accounts that waited three days, and gives each Customer the new email. */
export default async function finish(container: MedusaContainer): Promise<void> {
  try {
    for (const account of await finishMoves()) {
      await followAccountWorkflow(container).run({ input: account });
    }
  } catch (error) {
    // The next hour tries again, and a Customer also follows at the next visit.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Could not finish the moves of Accounts. ${messageOf(error)}`);
  }
}

export const config = { name: "finish-moves", schedule: "7 * * * *" };

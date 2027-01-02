import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { CARRIERS_MODULE } from "~/modules/carriers";
import type { CarriersModuleService } from "~/modules/carriers";
import type { StoredAccount } from "~/modules/carriers/service";
import { bell, send } from "~/odoo/alerts";
import { titleOf } from "~/parcels/known";
import { messageOf } from "~/workflows/error-message";
import { noteCarrierCheckWorkflow } from "~/workflows/note-carrier-check";
import { carrierOf } from "./accounts";
import { ask } from "./ask";
import { open } from "./vault";

async function check(container: MedusaContainer, account: StoredAccount): Promise<void> {
  const answer = await ask(account.id, await open(account.sealed));
  // A Carrier that is away says nothing about the account, and tomorrow is another day.
  if (answer._tag === "NoAnswer") {
    return;
  }
  const refusal = answer._tag === "Refused" ? answer.said : null;
  await noteCarrierCheckWorkflow(container).run({ input: { account, refusal } });
  if (refusal !== null) {
    const title = titleOf(carrierOf(account.id).id);
    // Medusa sends a key once, so one refusal rings once, however many days it lasts.
    await send(container, [
      bell(
        `carrier:${account.id}:${account.accepted_at.toISOString()}`,
        `${title} ya no acepta la cuenta de la tienda`,
        "Abre Settings › Carriers, corrige los datos de la cuenta y guárdala otra vez.",
      ),
    ]);
  }
}

/**
 * Asks each Carrier if the account of the shop still works. A password that ends shows itself in
 * the morning like this, and not with a Parcel on the table.
 */
export async function checkCarriers(container: MedusaContainer): Promise<void> {
  const accounts = await container
    .resolve<CarriersModuleService>(CARRIERS_MODULE)
    .listCarrierAccounts({});
  for (const account of accounts) {
    try {
      await check(container, account);
    } catch (error) {
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error(`Could not check the account with ${account.id}. ${messageOf(error)}`);
    }
  }
}

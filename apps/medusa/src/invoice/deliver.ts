import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { addressed, sentAbout, writeMail } from "~/email/mail";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import { tryLater } from "~/orders/retry";
import { messageOf } from "~/workflows/error-message";

async function send(container: MedusaContainer, syncId: string): Promise<void> {
  const about = { type: "invoice", id: syncId } as const;
  const mail = await writeMail(container, about);
  // One that failed keeps its key. One that nobody knows the end of, because
  // Medusa stopped in the middle, counts as sent: two emails are better than none.
  const earlier = (await sentAbout(container, [syncId])).filter(
    ({ status }) => status !== "failure",
  );
  if (mail) {
    await container
      .resolve(Modules.NOTIFICATION)
      .createNotifications(addressed(mail, about, earlier.length));
  }
}

/**
 * Sends each Invoice and each credit note to its Shopper.
 *
 * Odoo makes them, and Medusa delivers them (ADR-0017). One that fails tries
 * again until it works, and each try reads the address that the Order has then.
 */
export async function deliverInvoices(container: MedusaContainer): Promise<void> {
  const odoo = container.resolve<OdooModuleService>(ODOO_MODULE);
  await container.resolve(Modules.LOCKING).execute(
    "invoices",
    async () => {
      for (const sync of await odoo.undelivered()) {
        try {
          await send(container, sync.id);
          await odoo.updateSyncRecords({ id: sync.id, delivered_at: new Date(), reason: null });
        } catch (error) {
          await odoo.updateSyncRecords({ id: sync.id, ...tryLater(sync, messageOf(error)) });
        }
      }
    },
    { timeout: 60 },
  );
}

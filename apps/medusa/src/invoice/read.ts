import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { OdooBridge } from "@mze-store/odoo-bridge";
import type { Invoice } from "@mze-store/odoo-bridge";
import { Effect } from "effect";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import * as MedusaOdoo from "~/odoo/connection";

/** An Invoice or a credit note as Odoo has it now, for the Sync Record that made it. */
export async function readInvoice(
  container: MedusaContainer,
  syncId: string,
): Promise<{ readonly orderId: string; readonly invoice: Invoice }> {
  const odoo = container.resolve<OdooModuleService>(ODOO_MODULE);
  const { order_id: orderId, invoice_id: invoiceId } = await odoo.retrieveSyncRecord(syncId);
  const invoices = await OdooBridge.readInvoices(orderId).pipe(
    Effect.provide(MedusaOdoo.layer(odoo.connection)),
    Effect.runPromise,
  );
  const invoice = invoices.find(({ id }) => id === invoiceId);
  if (!invoice) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Odoo does not have this Invoice.");
  }

  return { orderId, invoice };
}

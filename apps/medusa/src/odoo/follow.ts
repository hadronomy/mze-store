import type { MedusaContainer } from "@medusajs/framework/types";
import type { OdooModuleService } from "~/modules/odoo";
import { ODOO_MODULE } from "~/modules/odoo";
import { importCatalogWorkflow } from "~/workflows/import-catalog";

/** One automatic check: an import that no Operator asked for. It does nothing while Automatic is off. */
export async function followOdoo(container: MedusaContainer): Promise<void> {
  const odoo = container.resolve<OdooModuleService>(ODOO_MODULE);
  if (odoo.connection.apiKey === undefined || (await odoo.currentContact())?.state === "off") {
    return;
  }

  await importCatalogWorkflow(container).run({
    input: { operatorId: null, approve: [], undoes: null },
  });
}

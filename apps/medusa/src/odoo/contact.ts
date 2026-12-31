import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { Cause, Option } from "effect";
import type { Check, SwitchedOff } from "~/modules/odoo/types";
import type { OdooModuleService } from "~/modules/odoo";
import { ODOO_MODULE } from "~/modules/odoo";

/** One writer at a time, or a check that ends could undo what an Operator just switched. */
const alone = (
  container: MedusaContainer,
  write: (odoo: OdooModuleService) => Promise<void>,
): Promise<void> =>
  container
    .resolve(Modules.LOCKING)
    .execute("odoo-contact", () => write(container.resolve<OdooModuleService>(ODOO_MODULE)));

export const noteCheck = (container: MedusaContainer, check: Check): Promise<void> =>
  alone(container, (odoo) => odoo.noteCheck(check));

export const switchOff = (container: MedusaContainer, by: SwitchedOff): Promise<void> =>
  alone(container, (odoo) => odoo.switchOff(by));

export const switchOn = (container: MedusaContainer): Promise<void> =>
  alone(container, (odoo) => odoo.switchOn());

interface ReadFailure {
  readonly message: string;
  /** Only the failures of Odoo itself can pass with no help. */
  readonly isRetryable?: boolean;
}

export const checkOf = (cause: Cause.Cause<ReadFailure>, reason: string): Check => ({
  state: Option.exists(Cause.findErrorOption(cause), ({ isRetryable }) => isRetryable === true)
    ? "silent"
    : "stuck",
  reason,
});

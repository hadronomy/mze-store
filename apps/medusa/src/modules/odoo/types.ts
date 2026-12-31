import type { OdooConnection } from "~/odoo/connection";

export const ODOO_MODULE = "odoo" as const;

/** Medusa keeps `database` at this level for its own connection, so Odoo's sits one level down. */
export type OdooOptions = { readonly connection: OdooConnection };

/** How one check of Odoo ended. */
export type Check =
  | { readonly state: "answered" }
  /** It can pass with no help, such as a restart of Odoo. */
  | { readonly state: "silent"; readonly reason: string }
  /** Every check will fail in the same way until somebody corrects something. */
  | { readonly state: "stuck"; readonly reason: string };

/** Who switched Automatic off, and the import whose Undo did it. */
export interface SwitchedOff {
  readonly operatorId: string;
  readonly undid: string | null;
}

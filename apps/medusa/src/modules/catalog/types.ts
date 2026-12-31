import type { OdooConnection } from "~/catalog/odoo";

export const CATALOG_MODULE = "catalog" as const;

/** Medusa keeps `database` at this level for its own connection, so Odoo's sits one level down. */
export type CatalogOptions = { readonly odoo: OdooConnection };

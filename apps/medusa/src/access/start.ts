import type { Policy } from "@mze-store/access";
import type { AbilityId } from "./shop";

/** The group that can always do everything. */
export const OWNERS = "Administradores";

/**
 * What each Operator Group can do before the first save. After it, the database is
 * the only source, and a change here does nothing in a shop that runs.
 */
export const START = {
  Tienda: ["orders.prepare", "products.publish", "import.see", "checkout.see"],
  Gestión: [
    "orders.prepare",
    "orders.refund",
    "products.make",
    "import.run",
    "import.rules",
    "checkout.change",
    "checkout.carriers",
    "customers.email",
    "customers.export",
    "customers.erase",
    "promotions.change",
    "odoo.control",
  ],
  [OWNERS]: [],
} satisfies Policy.Policy<AbilityId>;

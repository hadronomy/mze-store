import type { MedusaContainer } from "@medusajs/framework/types";
import { seedTerritory } from "~/territory/seed";
import { SPAIN_DECLARATION } from "~/territory/spain";

/**
 * Gives an existing database the shipping options and the pickup zone.
 *
 * The seed creates only what is absent, so a new database, which got them from
 * the first script, stays as it is.
 */
export default async function addShippingOptions({ container }: { container: MedusaContainer }) {
  await seedTerritory(container, SPAIN_DECLARATION);
}

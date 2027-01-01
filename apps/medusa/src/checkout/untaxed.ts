import type { MedusaContainer } from "@medusajs/framework/types";
import { provinceCodeSchema } from "@mze-store/territory/spain";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import type { UntaxedProvince } from "./settings";

/** The Provinces for which Odoo has no tax, as the latest Catalog Import found them. */
export async function readUntaxed(
  container: MedusaContainer,
): Promise<ReadonlyArray<UntaxedProvince>> {
  const stored = await container
    .resolve<OdooModuleService>(ODOO_MODULE)
    .listUntaxedProvinces({}, { order: { province: "ASC" } });

  return stored.map(({ province, reason }) => ({
    province: provinceCodeSchema.parse(province),
    reason,
  }));
}

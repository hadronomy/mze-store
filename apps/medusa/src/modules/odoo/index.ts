import { Module } from "@medusajs/framework/utils";
import OdooModuleService from "./service";
import { ODOO_MODULE } from "./types";

export { ODOO_MODULE };
export type { OdooModuleService };

export default Module(ODOO_MODULE, { service: OdooModuleService });

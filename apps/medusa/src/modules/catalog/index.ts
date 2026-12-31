import { Module } from "@medusajs/framework/utils";
import CatalogModuleService from "./service";
import { CATALOG_MODULE } from "./types";

export { CATALOG_MODULE };
export type { CatalogModuleService };

export default Module(CATALOG_MODULE, { service: CatalogModuleService });

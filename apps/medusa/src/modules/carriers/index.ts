import { Module } from "@medusajs/framework/utils";
import CarriersModuleService from "./service";
import { CARRIERS_MODULE } from "./types";

export { CARRIERS_MODULE };
export type { CarriersModuleService };

export default Module(CARRIERS_MODULE, { service: CarriersModuleService });

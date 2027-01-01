import { Module } from "@medusajs/framework/utils";
import AccessModuleService from "./service";
import { ACCESS_MODULE } from "./types";

export { ACCESS_MODULE };
export type { AccessModuleService };

export default Module(ACCESS_MODULE, { service: AccessModuleService });

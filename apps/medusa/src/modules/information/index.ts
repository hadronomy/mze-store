import { Module } from "@medusajs/framework/utils";
import InformationModuleService from "./service";
import { INFORMATION_MODULE } from "./types";

export { INFORMATION_MODULE };
export type { InformationModuleService };

export default Module(INFORMATION_MODULE, { service: InformationModuleService });

import { Module } from "@medusajs/framework/utils";
import ErasureModuleService from "./service";
import { ERASURE_MODULE } from "./types";

export { ERASURE_MODULE };
export type { ErasureModuleService };

export default Module(ERASURE_MODULE, { service: ErasureModuleService });

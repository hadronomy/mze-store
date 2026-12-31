import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import ResendService from "./service";

export type { ResendOptions } from "./service";

export default ModuleProvider(Modules.NOTIFICATION, { services: [ResendService] });

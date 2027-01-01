import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import PocketIdService from "./service";

export default ModuleProvider(Modules.AUTH, { services: [PocketIdService] });

import type { InferTypeOf } from "@medusajs/framework/types";
import { MedusaService } from "@medusajs/framework/utils";
import CarrierAccount from "~/modules/carriers/models/carrier-account";
import CarrierRule from "~/modules/carriers/models/carrier-rule";

export type StoredAccount = Omit<
  InferTypeOf<typeof CarrierAccount>,
  "created_at" | "updated_at" | "deleted_at"
>;

/** What the shop has with each Carrier. It stores, and `~/carriers` decides. */
export default class CarriersModuleService extends MedusaService({
  CarrierAccount,
  CarrierRule,
}) {}

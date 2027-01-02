import type { InferTypeOf } from "@medusajs/framework/types";
import { MedusaService } from "@medusajs/framework/utils";
import ErasureRequest from "~/modules/erasure/models/erasure-request";
import SealedCopy from "~/modules/erasure/models/sealed-copy";

export type StoredRequest = InferTypeOf<typeof ErasureRequest>;
export type StoredCopy = InferTypeOf<typeof SealedCopy>;

/** Who asked to be forgotten, and what the law keeps of them. It stores, and `~/erasure` decides. */
export default class ErasureModuleService extends MedusaService({ ErasureRequest, SealedCopy }) {}

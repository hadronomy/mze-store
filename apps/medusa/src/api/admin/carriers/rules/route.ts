import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readRules } from "~/carriers/rules";
import type { CarrierRulesResponse } from "~/carriers/types";

export async function GET(
  req: MedusaRequest,
  res: MedusaResponse<CarrierRulesResponse>,
): Promise<void> {
  res.json(await readRules(req.scope));
}

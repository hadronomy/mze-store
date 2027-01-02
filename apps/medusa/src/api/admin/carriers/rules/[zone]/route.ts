import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readRules } from "~/carriers/rules";
import type { CarrierRulesResponse } from "~/carriers/types";
import { chooseCarrierWorkflow } from "~/workflows/choose-carrier";
import type { ChooseCarrier } from "./schema";

export async function POST(
  req: MedusaRequest<ChooseCarrier>,
  res: MedusaResponse<CarrierRulesResponse>,
): Promise<void> {
  await chooseCarrierWorkflow(req.scope).run({
    input: { zone: req.params["zone"] ?? "", choice: req.validatedBody.choice },
  });

  res.json(await readRules(req.scope));
}

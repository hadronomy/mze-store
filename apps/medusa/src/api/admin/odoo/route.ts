import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { followOdoo } from "~/odoo/follow";
import { readOdoo } from "~/odoo/overview";
import { switchAutomaticWorkflow } from "~/workflows/switch-automatic";
import type { SwitchAutomatic } from "./schema";
import type { OdooResponse } from "./types";

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<OdooResponse>,
): Promise<void> {
  res.status(200).json(await readOdoo(req.scope));
}

/** Switches Automatic. When it goes on, the first check starts at once. */
export async function POST(
  req: AuthenticatedMedusaRequest<SwitchAutomatic>,
  res: MedusaResponse<OdooResponse>,
): Promise<void> {
  const { automatic: isOn } = req.validatedBody;
  await switchAutomaticWorkflow(req.scope).run({
    input: { isOn, operatorId: req.auth_context.actor_id },
  });
  if (isOn) {
    await followOdoo(req.scope);
  }

  res.status(200).json(await readOdoo(req.scope));
}

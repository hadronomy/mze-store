import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readActivity } from "~/access/read-activity";
import { ActivityQuerySchema } from "~/api/admin/access/schema";
import type { ActivityResponse } from "~/access/types";

/** Who did what, the newest first. */
export async function GET(
  req: MedusaRequest,
  res: MedusaResponse<ActivityResponse>,
): Promise<void> {
  res.json(await readActivity(req.scope, ActivityQuerySchema.parse(req.query)));
}

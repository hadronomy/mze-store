import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import { readErasures } from "~/erasure/overview";
import type { ErasuresResponse } from "~/erasure/types";

const Page = z.object({
  offset: z.coerce.number().int().min(0).catch(0),
  limit: z.coerce.number().int().min(1).max(100).catch(20),
});

/** The register of Erasures. */
export async function GET(
  req: MedusaRequest,
  res: MedusaResponse<ErasuresResponse>,
): Promise<void> {
  const { offset, limit } = Page.parse(req.query);
  res.json(await readErasures(req.scope, { skip: offset, take: limit }));
}

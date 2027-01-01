import { createHash, timingSafeEqual } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ENV } from "~/environment";
import { hearStockSignal } from "~/stock/signal";

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Compares digests, because two texts of different lengths cannot be compared in constant time. */
const comesFromOdoo = (authorization: string | undefined) =>
  ENV.ODOO_SIGNAL_SECRET !== undefined &&
  timingSafeEqual(digest(authorization ?? ""), digest(`Bearer ${ENV.ODOO_SIGNAL_SECRET}`));

/** The Stock Signal. It has no content, so its sender can change nothing but the moment of the next read. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  if (!comesFromOdoo(req.headers.authorization)) {
    res.sendStatus(401);
    return;
  }

  void hearStockSignal(req.scope);
  res.sendStatus(202);
}

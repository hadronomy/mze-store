import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { POCKET_ID } from "~/pocket-id";

/**
 * Pocket ID sends the browser here. The login page of the admin needs the name of
 * the sign-in in its address, and a return address must not have a query of its own.
 */
export function GET(req: MedusaRequest, res: MedusaResponse): void {
  const back = new URLSearchParams(req.originalUrl.split("?")[1]);
  back.set("auth_provider", POCKET_ID);
  res.redirect(`/app/login?${back.toString()}`);
}

import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

const Areas = z.object({ geo_zones: z.array(z.object({ type: z.string() })) });

/**
 * Refuses a Service Zone that covers a whole country.
 *
 * The page of Medusa for the areas of a zone knows only countries. It shows each
 * Province as “Spain”, and saves it as Spain, also when nobody changed anything.
 * A Shopper in Madrid would then get the delivery price of Canarias.
 */
export function refuseWholeCountry(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  const { data } = Areas.safeParse(req.body);
  if (data?.geo_zones.some(({ type }) => type === "country")) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Nothing was saved. A zone needs Provinces, and this page only knows whole countries. Use Settings, Shipping & checkout.",
    );
  }

  next();
}

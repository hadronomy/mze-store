import type { MedusaContainer, RemoteQueryEntryPoints } from "@medusajs/framework/types";
import { z } from "@medusajs/framework/zod";
import { refetchEntity } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { randomUUID } from "node:crypto";

// A query gives dates as `Date`, and JSON writes them as strings. `HttpTypes`
// describes only the second, so the routes use the type of the query.
export type TaxRate = RemoteQueryEntryPoints["tax_rate"];
export type TaxRegion = RemoteQueryEntryPoints["tax_region"];

const IdempotencyKeySchema = z.string().trim().min(1).max(200);

export function operationIdFromRequest(
  request: { get(name: string): string | undefined },
  scope: string,
): string {
  const header = request.get("Idempotency-Key") ?? request.get("X-Idempotency-Key");
  if (header === undefined) {
    return `${encodeURIComponent(scope)}--${randomUUID()}`;
  }

  const parsed = IdempotencyKeySchema.safeParse(header);
  if (!parsed.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Idempotency-Key must contain 1 to 200 characters.",
    );
  }

  const requestKey = parsed.data;
  return `${encodeURIComponent(scope)}--${encodeURIComponent(requestKey)}`;
}

export function refetchTaxRate(
  id: string,
  scope: MedusaContainer,
  fields: Array<string>,
): Promise<TaxRate> {
  return refetchEntity({ entity: "tax_rate", idOrFilter: id, scope, fields });
}

export function refetchTaxRegion(
  id: string,
  scope: MedusaContainer,
  fields: Array<string>,
): Promise<TaxRegion> {
  return refetchEntity({ entity: "tax_region", idOrFilter: id, scope, fields });
}

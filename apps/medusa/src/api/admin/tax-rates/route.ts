import { refetchEntities } from "@medusajs/framework/http";
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { CreateTaxRateDTO, HttpTypes, PaginatedResponse } from "@medusajs/framework/types";
import { createTaxRateWithAudit } from "~/workflows/tax-rate-audit-operations";
import { operationIdFromRequest, refetchTaxRate } from "~/api/admin/tax-rate-audit";
import type { TaxRate } from "~/api/admin/tax-rate-audit";

export async function POST(
  req: AuthenticatedMedusaRequest<HttpTypes.AdminCreateTaxRate, HttpTypes.SelectParams>,
  res: MedusaResponse<{ tax_rate: TaxRate }>,
): Promise<void> {
  const actorId = req.auth_context.actor_id;
  const operationId = operationIdFromRequest(req, "tax-rate:create");
  const data: CreateTaxRateDTO = {
    ...req.validatedBody,
    created_by: actorId,
  };

  const created = await createTaxRateWithAudit(req.scope, {
    data,
    actor: { kind: "operator", id: actorId },
    operationId,
  });

  const taxRate = await refetchTaxRate(created.id, req.scope, req.queryConfig.fields);
  res.status(200).json({ tax_rate: taxRate });
}

export async function GET(
  req: AuthenticatedMedusaRequest<HttpTypes.AdminTaxRateListParams>,
  res: MedusaResponse<PaginatedResponse<{ tax_rates: Array<TaxRate> }>>,
): Promise<void> {
  const { data, metadata } = await refetchEntities({
    entity: "tax_rate",
    idOrFilter: req.filterableFields,
    scope: req.scope,
    fields: req.queryConfig.fields,
    pagination: req.queryConfig.pagination,
  });

  res.status(200).json({
    tax_rates: data,
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
  });
}

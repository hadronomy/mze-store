import { refetchEntities } from "@medusajs/framework/http";
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { CreateTaxRegionDTO, HttpTypes, PaginatedResponse } from "@medusajs/framework/types";
import { operationIdFromRequest, refetchTaxRegion } from "~/api/admin/tax-rate-audit";
import { createTaxRegionWithAudit } from "~/workflows/tax-rate-audit-operations";
import type { TaxRegion } from "~/api/admin/tax-rate-audit";

export async function POST(
  req: AuthenticatedMedusaRequest<HttpTypes.AdminCreateTaxRegion, HttpTypes.AdminTaxRegionParams>,
  res: MedusaResponse<{ tax_region: TaxRegion }>,
): Promise<void> {
  const actorId = req.auth_context.actor_id;
  const operationId = operationIdFromRequest(req, "tax-region:create");
  const data: CreateTaxRegionDTO = {
    ...req.validatedBody,
    created_by: actorId,
  };

  const created = await createTaxRegionWithAudit(req.scope, {
    data,
    actor: { kind: "operator", id: actorId },
    operationId,
  });

  const taxRegion = await refetchTaxRegion(created.id, req.scope, req.queryConfig.fields);
  res.status(200).json({ tax_region: taxRegion });
}

export async function GET(
  req: AuthenticatedMedusaRequest<HttpTypes.AdminTaxRegionListParams>,
  res: MedusaResponse<PaginatedResponse<{ tax_regions: Array<TaxRegion> }>>,
): Promise<void> {
  const { data, metadata } = await refetchEntities({
    entity: "tax_regions",
    idOrFilter: req.filterableFields,
    scope: req.scope,
    fields: req.queryConfig.fields,
    pagination: req.queryConfig.pagination,
  });

  res.status(200).json({
    tax_regions: data,
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
  });
}

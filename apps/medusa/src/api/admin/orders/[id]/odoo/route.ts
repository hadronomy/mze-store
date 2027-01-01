import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import { followOrdersWorkflow } from "~/workflows/follow-orders";
import type { TryAgain } from "./schema";
import type { OrderOdooResponse } from "./types";

async function recordsOf(container: MedusaContainer, orderId: string): Promise<OrderOdooResponse> {
  const records = await container
    .resolve<OdooModuleService>(ODOO_MODULE)
    .listSyncRecords({ order_id: orderId }, { order: { happened_at: "ASC" } });
  const hasSale = records.some(({ kind, state }) => kind === "order" && state === "accepted");

  return {
    records: records.map((record) => ({
      id: record.id,
      kind: record.kind,
      state:
        record.state === "waiting" && record.kind !== "order" && !hasSale
          ? "blocked"
          : record.state,
      happened_at: record.happened_at.toISOString(),
      accepted_at: record.accepted_at?.toISOString() ?? null,
      next_try_at: record.reason === null ? null : record.next_try_at.toISOString(),
      reason: record.reason,
      sale_name: record.sale_name,
      invoice_number: record.invoice_number,
    })),
  };
}

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<OrderOdooResponse>,
): Promise<void> {
  res.json(await recordsOf(req.scope, req.params["id"] ?? ""));
}

/** Tries one of them again now. The answer says how that went. */
export async function POST(
  req: AuthenticatedMedusaRequest<TryAgain>,
  res: MedusaResponse<OrderOdooResponse>,
): Promise<void> {
  const orderId = req.params["id"] ?? "";
  const { record_id: again } = req.validatedBody;
  const { records } = await recordsOf(req.scope, orderId);
  const record = records.find(({ id }) => id === again);
  if (!record) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This Order has no such record.");
  }
  // The Shopper has the Invoice of an accepted one. The emails have their own way.
  if (record.state !== "accepted") {
    await followOrdersWorkflow(req.scope).run({ input: { again } });
  }

  res.json(await recordsOf(req.scope, orderId));
}

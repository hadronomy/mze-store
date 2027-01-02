import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import type { Sync } from "~/modules/odoo/service";

/** Most failures pass in a few minutes. One that lasts longer needs somebody who looks. */
const PATIENCE_MS = 60 * 60 * 1000;

/** What an Operator must know about the Orders, because Medusa cannot finish it alone. */
export interface OrderProblem {
  /** The same as long as it is the same problem. */
  readonly key: string;
  /** The Order, or the oldest one of them. */
  readonly orderId: string;
  readonly orderNumber: number;
  /** Refused by Odoo, without an answer for too long, or with an Invoice that reached nobody. */
  readonly what: "refused" | "late" | "undelivered";
  /** What Medusa sent: the Order, or something that came after it. */
  readonly kind: Sync["kind"];
  /** How many have the same problem. */
  readonly count: number;
  readonly reason: string;
}

const Orders = z.array(z.object({ id: z.string(), display_id: z.coerce.number() }));

/** The numbers that people know these Orders by. */
export async function numbersOf(
  container: MedusaContainer,
  orderIds: ReadonlyArray<string>,
): Promise<ReadonlyMap<string, number>> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: ["id", "display_id"],
    filters: { id: [...orderIds] },
  });

  return new Map(Orders.parse(data).map(({ id, display_id: number }) => [id, number]));
}

const countOrders = (records: ReadonlyArray<Sync>) =>
  new Set(records.map(({ order_id: id }) => id)).size;

/**
 * Each refusal is a problem of its own, because each needs its own correction.
 * The ones that wait have one cause together, so they are one problem, and its
 * key is the oldest of them.
 */
export async function readOrderProblems(
  container: MedusaContainer,
  now = new Date(),
): Promise<ReadonlyArray<OrderProblem>> {
  const odoo = container.resolve<OdooModuleService>(ODOO_MODULE);
  const before = new Date(now.getTime() - PATIENCE_MS);
  const [contact, refused, waiting, undelivered] = await Promise.all([
    odoo.currentContact(),
    odoo.listSyncRecords({ state: "refused" }, { order: { happened_at: "ASC" } }),
    odoo.listSyncRecords(
      { state: "waiting", tries: { $gt: 0 }, happened_at: { $lte: before } },
      { order: { happened_at: "ASC" } },
    ),
    odoo.listSyncRecords(
      {
        state: "accepted",
        invoice_id: { $ne: null },
        delivered_at: null,
        accepted_at: { $lte: before },
      },
      { order: { happened_at: "ASC" } },
    ),
  ]);
  // The silence of Odoo is a problem that the connection tells already.
  const late = contact?.state === "silent" ? [] : waiting;
  const numbers = await numbersOf(
    container,
    [...refused, ...late, ...undelivered].map(({ order_id: id }) => id),
  );
  const problem = (what: OrderProblem["what"], record: Sync, count = 1): OrderProblem => ({
    key: `${what}:${record.id}`,
    orderId: record.order_id,
    orderNumber: numbers.get(record.order_id) ?? 0,
    what,
    kind: record.kind,
    count,
    reason: record.reason ?? "",
  });
  const [latest] = late;
  const [unsent] = undelivered;

  return [
    ...refused.map((record) => problem("refused", record)),
    ...(latest ? [problem("late", latest, countOrders(late))] : []),
    ...(unsent ? [problem("undelivered", unsent, undelivered.length)] : []),
  ];
}

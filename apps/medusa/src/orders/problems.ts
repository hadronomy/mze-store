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
  readonly title: string;
  readonly reason: string;
  readonly advice: string;
}

const REFUSED = {
  order: "Order",
  parcel: "a Parcel of Order",
  cancellation: "the cancellation of Order",
  refund: "the refund of Order",
} as const satisfies Record<Sync["kind"], string>;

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
  const about = (record: Sync) => ({
    orderId: record.order_id,
    orderNumber: numbers.get(record.order_id) ?? 0,
    reason: record.reason ?? "",
  });
  const [latest] = late;
  const [unsent] = undelivered;

  return [
    ...refused.map((record) => ({
      ...about(record),
      key: `refused:${record.id}`,
      title: `Odoo refused ${REFUSED[record.kind]} ${numbers.get(record.order_id) ?? ""}`,
      advice: "Correct it in Odoo or in the shop. Then press “Try again” on the page of the Order.",
    })),
    ...(latest
      ? [
          {
            ...about(latest),
            key: `late:${latest.id}`,
            title:
              countOrders(late) === 1
                ? `Order ${numbers.get(latest.order_id) ?? ""} still waits for Odoo`
                : `${countOrders(late)} Orders still wait for Odoo`,
            advice:
              "Medusa tries again each few minutes. The rest of Odoo answers, so somebody must look at it there.",
          },
        ]
      : []),
    ...(unsent
      ? [
          {
            ...about(unsent),
            key: `undelivered:${unsent.id}`,
            title:
              undelivered.length === 1
                ? `The Invoice of Order ${numbers.get(unsent.order_id) ?? ""} did not reach the Shopper`
                : `${undelivered.length} Invoices did not reach their Shoppers`,
            advice:
              "Look at the email address of the Order. Medusa tries again, and uses the address that is there then.",
          },
        ]
      : []),
  ];
}

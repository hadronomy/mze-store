import type { MedusaContainer } from "@medusajs/framework/types";
import { z } from "@medusajs/framework/zod";
import { ERASURE_MODULE } from "~/modules/erasure";
import type { ErasureModuleService } from "~/modules/erasure";
import { databaseOf, isAddressOfSomebody } from "./database";
import { openOrdersIn } from "./open-orders";
import { traceOf } from "./trace";
import type { Trace } from "./trace";

/** As long as the legal guarantee of a Product. The Order stays after that, without its buyer. */
const RETENTION_WINDOW = "3 years";

/** Somebody who comes back to a Cart does it in days. */
const CART_WINDOW = "30 days";

/** One hour does this many, so that the first run over an old shop does not hold the database. */
const BATCH = 200;

const Ids = z
  .object({ rows: z.array(z.object({ id: z.string() })) })
  .transform(({ rows }) => rows.map(({ id }) => id));

/** The requests whose days are over. One with an Order on its way waits for the Parcel. */
export async function dueRequests(container: MedusaContainer): Promise<ReadonlyArray<string>> {
  const requests = await container
    .resolve<ErasureModuleService>(ERASURE_MODULE)
    .listErasureRequests(
      { $or: [{ state: "working" }, { state: "waiting", due_at: { $lte: new Date() } }] },
      { order: { due_at: "ASC" }, take: BATCH },
    );
  const ready: Array<string> = [];
  for (const { id, state, customer_id: customerId } of requests) {
    const isReady =
      state === "working" ||
      (await openOrdersIn(container, (await traceOf(container, customerId)).orders)).length === 0;
    if (isReady) {
      ready.push(id);
    }
  }

  return ready;
}

/** The Orders that are older than the Retention Window and still name their buyer. */
export async function oldOrders(container: MedusaContainer): Promise<ReadonlyArray<string>> {
  const old = Ids.parse(
    await databaseOf(container).raw(
      `select o.id from "order" o
       where o.email is not null and not o.is_draft_order
         and o.created_at < now() - cast(:window as interval)
         and not exists (
           select 1 from fulfillment f join order_fulfillment link on link.fulfillment_id = f.id
           where link.order_id = o.id and f.canceled_at is null
             and coalesce(f.delivered_at, f.shipped_at, f.created_at) >= now() - cast(:window as interval)
         )
       order by o.created_at limit :batch`,
      { window: RETENTION_WINDOW, batch: BATCH },
    ),
  );
  const closed: Array<string> = [];
  for (const id of old) {
    if ((await openOrdersIn(container, [id])).length === 0) {
      closed.push(id);
    }
  }

  return closed;
}

/** The Carts that never became an Order, and the guests who left nothing else. */
export async function leftCarts(container: MedusaContainer): Promise<Trace | undefined> {
  const sql = databaseOf(container);
  const carts = Ids.parse(
    await sql.raw(
      `select c.id from cart c
       where c.updated_at < now() - cast(:window as interval)
         and not exists (select 1 from order_cart oc where oc.cart_id = c.id)
         and (c.email is not null or exists (
           select 1 from cart_address a
           where a.id in (c.shipping_address_id, c.billing_address_id) and ${isAddressOfSomebody("a")}
         ))
       order by c.updated_at limit :batch`,
      { window: CART_WINDOW, batch: BATCH },
    ),
  );
  if (carts.length === 0) {
    return undefined;
  }
  const customers = Ids.parse(
    await sql.raw(
      `select g.id from customer g
       where not g.has_account
         and g.id in (select customer_id from cart where id = any(:carts))
         and not exists (select 1 from "order" o where o.customer_id = g.id)
         and not exists (select 1 from cart c where c.customer_id = g.id and not c.id = any(:carts))`,
      { carts },
    ),
  );

  return { customers, carts, orders: [], emails: [] };
}

/** The Sealed Copies that no judge can ask for any more. */
export const oldCopies = async (container: MedusaContainer): Promise<ReadonlyArray<string>> =>
  (
    await container
      .resolve<ErasureModuleService>(ERASURE_MODULE)
      .listSealedCopies({ destroy_at: { $lte: new Date() } }, { select: ["id"], take: BATCH })
  ).map(({ id }) => id);

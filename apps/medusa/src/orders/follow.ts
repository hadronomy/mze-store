import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { OdooBridge, OperationRefused } from "@mze-store/odoo-bridge";
import type { Accepted } from "@mze-store/odoo-bridge";
import { Data, Effect, Schema } from "effect";
import { ODOO_MODULE } from "~/modules/odoo";
import type { OdooModuleService } from "~/modules/odoo";
import type { Sync } from "~/modules/odoo/service";
import * as MedusaOdoo from "~/odoo/connection";
import { messageOf } from "~/workflows/error-message";
import { findNews } from "./news";
import { readOperation, writeRequest } from "./request";
import { tryLater } from "./retry";

const odooOf = (container: MedusaContainer) => container.resolve<OdooModuleService>(ODOO_MODULE);

/** Medusa cannot write the request now, for example because Stripe does not answer. */
class RequestNotReady extends Data.TaggedError("RequestNotReady")<{ readonly message: string }> {}

/** Writes down everything that happened since the last time. */
async function writeDown(container: MedusaContainer): Promise<void> {
  const news = await findNews(container);
  await odooOf(container).createSyncRecords(
    news.map((item) => ({ ...item, next_try_at: item.happened_at })),
  );
}

/**
 * An Order that Odoo refused, and that somebody cancelled then, needs no Invoice.
 *
 * Odoo saved nothing of it. An Order that still waits is different: Odoo can have
 * it, when only the answer got lost. The refund can come after the cancellation,
 * so the Orders that are dropped already count here too.
 */
async function dropCancelled(container: MedusaContainer): Promise<void> {
  const odoo = odooOf(container);
  const without = await odoo.listSyncRecords({ kind: "order", state: ["refused", "dropped"] });
  const cancelled = await odoo.listSyncRecords({
    kind: "cancellation",
    order_id: without.map(({ order_id: id }) => id),
  });
  const records = await odoo.listSyncRecords({
    order_id: cancelled.map(({ order_id: id }) => id),
    state: ["refused", "waiting"],
  });
  await odoo.updateSyncRecords(
    records.map(({ id }) => ({
      id,
      state: "dropped" as const,
      request: null,
      counted_at: new Date(),
    })),
  );
}

/** The next record to bring to Odoo. What happened to an Order waits until Odoo has the Order. */
async function nextDue(container: MedusaContainer): Promise<Sync | undefined> {
  const { rows } = await container
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw<{ readonly rows: unknown }>(
      `select record.id
     from sync_record as record
     where record.state = 'waiting' and record.next_try_at <= ? and (
       record.kind = 'order' or exists (
         select from sync_record as sale
         where sale.kind = 'order' and sale.key = record.order_id and sale.state = 'accepted'
       )
     )
     order by record.happened_at, record.id
     limit 1`,
      // Medusa writes the time of the next try, so the clock of Medusa reads it too.
      [new Date()],
    );
  const [due] = z.array(z.object({ id: z.string() })).parse(rows);

  return due && odooOf(container).retrieveSyncRecord(due.id);
}

const isRefusal = Schema.is(OperationRefused);

/** An Order that the contract with Odoo does not allow stops by itself, and the others go on. */
const check = (sync: Pick<Sync, "kind" | "request">) =>
  Effect.try({
    try: () => readOperation(sync),
    catch: (error) => new OperationRefused({ code: "invalid", reason: messageOf(error) }),
  });

/** Saves the request before its first journey, so that every try says the same. */
const operationOf = (container: MedusaContainer, sync: Sync) =>
  sync.request === null
    ? Effect.tryPromise({
        try: () => writeRequest(container, sync),
        catch: (error) =>
          isRefusal(error) ? error : new RequestNotReady({ message: messageOf(error) }),
      }).pipe(
        Effect.bindTo("request"),
        Effect.bind("operation", ({ request }) =>
          check({ kind: sync.kind, request: { ...request } }),
        ),
        Effect.tap(({ request }) =>
          Effect.promise(() => odooOf(container).updateSyncRecords({ id: sync.id, request })),
        ),
        Effect.map(({ operation }) => operation),
      )
    : check(sync);

const accept = ({ sale, invoice }: Accepted) => ({
  state: "accepted" as const,
  request: null,
  reason: null,
  accepted_at: new Date(),
  sale_name: sale.name,
  invoice_id: invoice?.id ?? null,
  invoice_number: invoice?.number ?? null,
  // From here on, these count for the delivery of the Invoice.
  tries: 0,
  next_try_at: new Date(),
});

/** How one try ended. When Odoo itself is away, the other records need no try now. */
const bring = (container: MedusaContainer, sync: Sync) =>
  operationOf(container, sync).pipe(
    Effect.flatMap(OdooBridge.send),
    Effect.map((answer) => ({ isAway: false, news: accept(answer) })),
    Effect.catchTags({
      OperationRefused: ({ reason }) =>
        Effect.succeed({
          isAway: false,
          news: { state: "refused" as const, request: null, reason },
        }),
      OdooRequestRejected: ({ message }) =>
        Effect.succeed({ isAway: false, news: tryLater(sync, message) }),
      RequestNotReady: ({ message }) =>
        Effect.succeed({ isAway: false, news: tryLater(sync, message) }),
    }),
    Effect.catch(({ message }) => Effect.succeed({ isAway: true, news: tryLater(sync, message) })),
  );

/**
 * Brings to Odoo whatever happened to the Orders.
 *
 * Everybody calls this same function: the events, so that it is quick, and the
 * clock, so that nothing is lost. It is safe to call at any time and to stop in
 * the middle. Odoo does each operation once.
 */
export async function followOrders(container: MedusaContainer): Promise<void> {
  const odoo = odooOf(container);
  await container.resolve(Modules.LOCKING).execute(
    "odoo-orders",
    async () => {
      await writeDown(container);
      await dropCancelled(container);
      if (odoo.connection.apiKey === undefined) {
        return;
      }
      for (
        let sync = await nextDue(container);
        sync !== undefined;
        sync = await nextDue(container)
      ) {
        const { isAway, news } = await bring(container, sync).pipe(
          Effect.provide(MedusaOdoo.layer(odoo.connection)),
          Effect.runPromise,
        );
        await odoo.updateSyncRecords({ id: sync.id, ...news });
        if (isAway) {
          return;
        }
      }
    },
    { timeout: 60 },
  );
}

/**
 * The next run takes a record first, because an Operator corrected what was wrong.
 *
 * Odoo saved nothing of a refused one, so Medusa writes its request anew. One
 * that waits keeps its request: Odoo can have it already. An accepted one sends
 * its Invoice to the Shopper again.
 */
export async function askAgain(container: MedusaContainer, syncId: string): Promise<void> {
  const odoo = odooOf(container);
  const now = { reason: null, next_try_at: new Date() };
  await odoo.updateSyncRecords({
    selector: { id: syncId, state: ["refused", "waiting"] },
    data: { state: "waiting", ...now },
  });
  await odoo.updateSyncRecords({
    selector: { id: syncId, state: "accepted" },
    data: { delivered_at: null, ...now },
  });
}

import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

const News = z.object({
  kind: z.enum(["order", "parcel", "cancellation", "refund"]),
  key: z.string(),
  order_id: z.string(),
  happened_at: z.coerce.date(),
});

/** Something that happened to an Order, and that has no Sync Record yet. */
export type News = Readonly<z.infer<typeof News>>;

/**
 * Finds what happened and is not written down, the oldest first.
 *
 * It looks at what Medusa saved, and not at the events. An event can get lost
 * when Medusa stops at the wrong moment, and a saved payment cannot.
 *
 * Only a paid Order is news. What happens to the others is nothing for Odoo.
 */
export async function findNews(container: MedusaContainer): Promise<ReadonlyArray<News>> {
  const { rows } = await container
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw<{ readonly rows: unknown }>(
      `with sale as (
       select link.order_id, min(payment.captured_at) as happened_at
       from payment
       join order_payment_collection as link
         on link.payment_collection_id = payment.payment_collection_id and link.deleted_at is null
       where payment.captured_at is not null and payment.deleted_at is null
       group by link.order_id
     ), news as (
       select 'order' as kind, order_id as key, order_id, happened_at from sale
       union all
       select 'parcel', parcel.id, link.order_id, coalesce(parcel.shipped_at, parcel.delivered_at)
       from fulfillment as parcel
       join order_fulfillment as link on link.fulfillment_id = parcel.id and link.deleted_at is null
       where coalesce(parcel.shipped_at, parcel.delivered_at) is not null
         and parcel.canceled_at is null
         and parcel.deleted_at is null
       union all
       select 'cancellation', id, id, canceled_at from "order" where canceled_at is not null
       union all
       select 'refund', refund.id, link.order_id, refund.created_at
       from refund
       join payment on payment.id = refund.payment_id
       join order_payment_collection as link
         on link.payment_collection_id = payment.payment_collection_id and link.deleted_at is null
       where refund.status = 'succeeded' and refund.deleted_at is null
     )
     select kind, key, order_id, happened_at
     from news
     where order_id in (select order_id from sale)
       and not exists (
         select from sync_record as known where known.kind = news.kind and known.key = news.key
       )
     order by happened_at`,
    );

  return z.array(News).parse(rows);
}

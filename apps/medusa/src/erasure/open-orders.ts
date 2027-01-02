import type { MedusaContainer } from "@medusajs/framework/types";
import { z } from "@medusajs/framework/zod";
import { databaseOf } from "./database";

const Numbers = z.object({ rows: z.array(z.object({ number: z.coerce.number() })) });

/**
 * The Orders that still need their buyer, by number.
 *
 * A Parcel needs an address, and an Invoice needs an email. After that the shop needs nobody: a
 * carrier does not always say that a Parcel arrived, so two weeks on the way count as arrived.
 */
export const openOrdersIn = async (
  container: MedusaContainer,
  orderIds: ReadonlyArray<string>,
): Promise<ReadonlyArray<number>> =>
  Numbers.parse(
    await databaseOf(container).raw(
      `select o.display_id as number from "order" o
       where o.id = any(:orderIds) and (
         (o.canceled_at is null and exists (
           select 1 from order_item i join order_line_item l on l.id = i.item_id
           where i.order_id = o.id and i.version = o.version and i.deleted_at is null
             and l.requires_shipping
             and i.delivered_quantity + i.return_received_quantity + i.written_off_quantity < i.quantity
             and not (i.shipped_quantity >= i.quantity and (
               select max(f.shipped_at) from fulfillment f
               join order_fulfillment link on link.fulfillment_id = f.id
               where link.order_id = o.id and f.canceled_at is null
             ) < now() - interval '14 days')
         ))
         or exists (
           select 1 from sync_record s where s.order_id = o.id and (
             s.state in ('waiting', 'refused')
             or (s.state = 'accepted' and s.invoice_id is not null and s.delivered_at is null)
           )
         )
       )
       order by o.created_at`,
      { orderIds: [...orderIds] },
    ),
  ).rows.map(({ number }) => number);

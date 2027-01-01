import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { KEPT_BY } from "./reservation";

/** An Order that the shop promised more pieces than it has. */
const Shortage = z.object({
  id: z.string(),
  orderId: z.string(),
  orderNumber: z.coerce.number(),
  product: z.string(),
  needs: z.coerce.number(),
  has: z.coerce.number(),
});
export type Shortage = Readonly<z.infer<typeof Shortage>>;

/** “Order 482913 needs 1 Rose water, and the shop has 0” */
export const titleOf = ({ orderNumber, needs, product, has }: Shortage): string =>
  `Order ${orderNumber} needs ${needs} ${product}, and the shop has ${has}`;

/**
 * The Orders that the shop cannot fill with what the latest Stock Reading counted.
 *
 * Odoo already left out the pieces of the Orders that it has, so the shop has
 * those too. When an Order of Odoo misses a piece, the free number is below zero.
 *
 * The oldest Order gets its pieces first, so only the ones that are left without
 * are here. The piece that stays for the till counts as one that the shop has.
 * A payment that is open is no Order yet, and can still end without one.
 */
export async function readShortages(container: MedusaContainer): Promise<ReadonlyArray<Shortage>> {
  const { rows } = await container
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw<{ readonly rows: unknown }>(
      `with promise as (
       select
         reservation.id,
         reservation.line_item_id,
         reservation.quantity,
         known.free + coalesce(
           sum(reservation.quantity) filter (where exists (
             select from order_item as item
             join sync_record as sale on sale.kind = 'order' and sale.key = item.order_id
             where item.item_id = reservation.line_item_id and sale.counted_at is not null
           )) over (partition by reservation.inventory_item_id),
           0
         ) as free,
         sum(reservation.quantity) over (
           partition by reservation.inventory_item_id
           order by reservation.created_at, reservation.id
         ) as until_here
       from reservation_item as reservation
       join online_allocation as known
         on known.inventory_item_id = reservation.inventory_item_id and known.deleted_at is null
       where reservation.deleted_at is null and reservation.created_by is distinct from ?
     )
     select distinct
       promise.id,
       "order".id as "orderId",
       "order".display_id as "orderNumber",
       coalesce(line.product_title, line.title) as product,
       promise.quantity as needs,
       greatest(promise.free - promise.until_here + promise.quantity, 0) as has
     from promise
     join order_line_item as line on line.id = promise.line_item_id
     join order_item as item on item.item_id = line.id and item.deleted_at is null
     join "order" on "order".id = item.order_id and "order".deleted_at is null
     where promise.until_here > promise.free
     order by "orderNumber"`,
      [KEPT_BY],
    );

  return z.array(Shortage).parse(rows);
}

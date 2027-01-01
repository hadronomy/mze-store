import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

/**
 * The pieces of each Inventory Item that the web gave away and that Odoo still
 * counts as free, as a SQL query of `inventory_item_id` and `pieces`.
 *
 * There are two kinds of them:
 * - a Reservation that belongs to no Sync Record: a payment that is open, or an
 *   Order that was paid a moment ago;
 * - all of an Order that Odoo does not count yet. Its Reservation is no help here:
 *   it is gone as soon as somebody prepares the Parcel.
 *
 * It has one parameter: the Orders that the Stock Reading in hand counts, and
 * that are not marked so yet.
 */
export const UNSEEN = `
  select inventory_item_id, sum(pieces) as pieces
  from (
    select reservation.inventory_item_id, reservation.quantity as pieces
    from reservation_item as reservation
    where reservation.deleted_at is null and not exists (
      select from order_item as item
      join sync_record as sale on sale.kind = 'order' and sale.key = item.order_id
      where item.item_id = reservation.line_item_id and item.deleted_at is null
    )
    union all
    select part.inventory_item_id, item.quantity * part.required_quantity
    from sync_record as sale
    join "order" on "order".id = sale.key
    join order_item as item
      on item.order_id = "order".id and item.version = "order".version and item.deleted_at is null
    join order_line_item as line on line.id = item.item_id
    join product_variant_inventory_item as part
      on part.variant_id = line.variant_id and part.deleted_at is null
    where sale.kind = 'order'
      and sale.counted_at is null
      and not sale.key = any(cast(? as text[]))
  ) as given
  group by inventory_item_id`;

const Row = z.object({ inventory_item_id: z.string(), pieces: z.coerce.number() });

/** The pieces that Odoo does not know of, for these Inventory Items. */
export async function unseenOf(
  container: MedusaContainer,
  itemIds: ReadonlyArray<string>,
): Promise<ReadonlyMap<string, number>> {
  const { rows } = await container
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw<{ readonly rows: unknown }>(
      `select * from (${UNSEEN}) as unseen where inventory_item_id = any(cast(? as text[]))`,
      [[], [...itemIds]],
    );

  return new Map(
    z
      .array(Row)
      .parse(rows)
      .map((row) => [row.inventory_item_id, row.pieces]),
  );
}

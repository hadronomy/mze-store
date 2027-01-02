import { z } from "@medusajs/framework/zod";
import { databaseOf, FORGET_ADDRESS, isAddressOfSomebody } from "~/erasure/database";
import { dayOf, place } from "~/erasure/place";
import type { Line } from "~/erasure/place";

const Parcels = z.object({
  rows: z.array(z.object({ packed: z.coerce.date(), tracking: z.array(z.string()) })),
});

const IDS = "select fulfillment_id from order_fulfillment where order_id = any(:ids)";

/** A Parcel has its own copy of the address, and the numbers that lead to it at the carrier. */
export const parcels = place("parcels", {
  find: async (container, { orders: ids }) =>
    Parcels.parse(
      await databaseOf(container).raw(
        `select f.created_at as packed,
           array(select l.tracking_number from fulfillment_label l where l.fulfillment_id = f.id) as tracking
         from fulfillment f
         where f.id in (${IDS}) and (
           exists (select 1 from fulfillment_label l where l.fulfillment_id = f.id)
           or exists (select 1 from fulfillment_address a
             where a.id = f.delivery_address_id and ${isAddressOfSomebody("a")})
         )`,
        { ids },
      ),
    ).rows,
  tell: ({ packed, tracking }) => [
    ["Preparado", dayOf(packed)],
    ...tracking.map((number): Line => ["Número de seguimiento", number]),
  ],
  empty: (container, { orders: ids }) =>
    databaseOf(container).transaction(async (sql) => {
      await sql.raw(`delete from fulfillment_label where fulfillment_id in (${IDS})`, { ids });
      await sql.raw(
        `update fulfillment set metadata = metadata - 'made'
         where id in (${IDS}) and metadata->'made' is not null`,
        { ids },
      );
      await sql.raw(
        `update fulfillment_address set ${FORGET_ADDRESS}
         where id in (select delivery_address_id from fulfillment where id in (${IDS}))`,
        { ids },
      );
    }),
});

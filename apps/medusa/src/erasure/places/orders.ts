import { z } from "@medusajs/framework/zod";
import { databaseOf, FORGET_ADDRESS, isAddressOfSomebody } from "~/erasure/database";
import { dayOf, place } from "~/erasure/place";
import type { Line } from "~/erasure/place";

const Orders = z.object({
  rows: z.array(
    z.object({
      number: z.coerce.number(),
      bought: z.coerce.date(),
      email: z.string().nullable(),
      addresses: z.array(z.string()),
      tax_ids: z.array(z.string()),
      products: z.array(z.string()),
      corrections: z.array(z.string()),
    }),
  ),
});

/** What an Operator corrected in an Order. Medusa keeps the values of before and after. */
const CORRECTIONS = "action = 'UPDATE_ORDER_PROPERTIES' and details is not null";

/** An Order stays, because it is what the shop sold. It forgets who bought it. */
export const orders = place("orders", {
  find: async (container, { orders: ids }) =>
    Orders.parse(
      await databaseOf(container).raw(
        `select o.display_id as number, o.created_at as bought, o.email,
           array(select concat_ws(', ', nullif(concat_ws(' ', a.first_name, a.last_name), ''), a.company,
             a.address_1, a.address_2, concat_ws(' ', a.postal_code, a.city), a.phone)
             from order_address a where a.id in (o.shipping_address_id, o.billing_address_id)) as addresses,
           array(select distinct a.metadata->>'tax_id' from order_address a
             where a.id in (o.shipping_address_id, o.billing_address_id) and a.metadata->>'tax_id' is not null) as tax_ids,
           array(select concat(i.quantity::float, ' × ', l.title) from order_item i
             join order_line_item l on l.id = i.item_id
             where i.order_id = o.id and i.version = o.version and i.deleted_at is null) as products,
           array(select h.details::text from order_change_action h
             where h.order_id = o.id and ${CORRECTIONS}) as corrections
         from "order" o
         where o.id = any(:ids) and (
           o.email is not null
           or exists (select 1 from order_address a
             where a.id in (o.shipping_address_id, o.billing_address_id) and ${isAddressOfSomebody("a")})
           or exists (select 1 from order_change_action where order_id = o.id and ${CORRECTIONS})
         )
         order by o.created_at`,
        { ids },
      ),
    ).rows,
  tell: ({ number, bought, email, addresses, tax_ids: taxIds, products }) => [
    ["Número de pedido", String(number)],
    ["Fecha", dayOf(bought)],
    ["Productos", products.join(", ")],
    ["Correo electrónico", email],
    ...addresses.map((address): Line => ["Dirección", address]),
    ...taxIds.map((taxId): Line => ["NIF", taxId]),
  ],
  empty: (container, { orders: ids }) =>
    databaseOf(container).transaction(async (sql) => {
      await sql.raw(
        `update order_address set ${FORGET_ADDRESS} where id in (
           select unnest(array[shipping_address_id, billing_address_id]) from "order" where id = any(:ids)
         )`,
        { ids },
      );
      await sql.raw(
        `update order_change_action set details = null, updated_at = now()
         where order_id = any(:ids) and ${CORRECTIONS}`,
        { ids },
      );
      await sql.raw('update "order" set email = null, updated_at = now() where id = any(:ids)', {
        ids,
      });
    }),
});

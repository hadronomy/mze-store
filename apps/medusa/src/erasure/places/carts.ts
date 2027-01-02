import { z } from "@medusajs/framework/zod";
import { databaseOf, FORGET_ADDRESS, isAddressOfSomebody } from "~/erasure/database";
import { dayOf, place } from "~/erasure/place";

const Carts = z.object({
  rows: z.array(z.object({ started: z.coerce.date(), email: z.string().nullable() })),
});

const ADDRESSES = `select unnest(array[shipping_address_id, billing_address_id]) from cart where id = any(:ids)`;

/** An Order is a copy of its Cart, so the Cart has the same person once more. */
export const carts = place("carts", {
  find: async (container, { carts: ids }) =>
    Carts.parse(
      await databaseOf(container).raw(
        `select c.created_at as started, c.email from cart c
         where c.id = any(:ids) and (
           c.email is not null or exists (
             select 1 from cart_address a
             where a.id in (c.shipping_address_id, c.billing_address_id) and ${isAddressOfSomebody("a")}
           )
         )`,
        { ids },
      ),
    ).rows,
  tell: ({ started, email }) => [
    ["Empezado", dayOf(started)],
    ["Correo electrónico", email],
  ],
  empty: (container, { carts: ids }) =>
    databaseOf(container).transaction(async (sql) => {
      await sql.raw(`update cart_address set ${FORGET_ADDRESS} where id in (${ADDRESSES})`, {
        ids,
      });
      await sql.raw(
        "update cart set email = null, metadata = null, updated_at = now() where id = any(:ids)",
        { ids },
      );
    }),
});

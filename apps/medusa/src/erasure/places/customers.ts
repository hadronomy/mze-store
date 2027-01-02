import { z } from "@medusajs/framework/zod";
import { databaseOf } from "~/erasure/database";
import { dayOf, place } from "~/erasure/place";
import type { Line } from "~/erasure/place";

const Customers = z.object({
  rows: z.array(
    z.object({
      email: z.string().nullable(),
      first_name: z.string().nullable(),
      last_name: z.string().nullable(),
      company_name: z.string().nullable(),
      phone: z.string().nullable(),
      since: z.coerce.date(),
      addresses: z.array(z.string()),
    }),
  ),
});

/**
 * The Customer, which stays as a Tombstone: a row without a person, so that old Orders still open.
 *
 * It also finds the ones that somebody deleted. Medusa only hides those.
 */
export const customers = place("customers", {
  find: async (container, { customers: ids }) =>
    Customers.parse(
      await databaseOf(container).raw(
        `select c.email, c.first_name, c.last_name, c.company_name, c.phone, c.created_at as since,
           array(select concat_ws(', ', nullif(concat_ws(' ', a.first_name, a.last_name), ''), a.company,
             a.address_1, a.address_2, concat_ws(' ', a.postal_code, a.city), a.phone) from customer_address a where a.customer_id = c.id) as addresses
         from customer c
         where c.id = any(:ids) and (
           coalesce(c.email, c.first_name, c.last_name, c.company_name, c.phone, c.metadata::text) is not null
           or exists (select 1 from customer_address a where a.customer_id = c.id)
         )`,
        { ids },
      ),
    ).rows,
  tell: ({ email, first_name: first, last_name: last, company_name: company, phone, ...rest }) => [
    ["Nombre", [first, last].filter(Boolean).join(" ")],
    ["Empresa", company],
    ["Correo electrónico", email],
    ["Teléfono", phone],
    ["Desde", dayOf(rest.since)],
    ...rest.addresses.map((address): Line => ["Dirección", address]),
  ],
  empty: (container, { customers: ids }) =>
    databaseOf(container).transaction(async (sql) => {
      await sql.raw("delete from customer_address where customer_id = any(:ids)", { ids });
      await sql.raw("delete from customer_group_customer where customer_id = any(:ids)", { ids });
      await sql.raw(
        `update customer set email = null, first_name = null, last_name = null, company_name = null,
           phone = null, metadata = null, has_account = false, updated_at = now()
         where id = any(:ids)`,
        { ids },
      );
    }),
});

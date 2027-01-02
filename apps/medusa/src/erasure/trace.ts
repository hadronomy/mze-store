import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { databaseOf } from "./database";

const Ids = z.array(z.string());

/** Where a person is in the shop. Every place of `./places` starts from it. */
export const Trace = z.object({
  customers: Ids,
  orders: Ids,
  carts: Ids,
  /** In lower case. */
  emails: Ids,
});
export type Trace = z.infer<typeof Trace>;

const Rows = z.object({ rows: z.array(z.object({ id: z.string() })) });
const Person = z.object({ rows: z.array(z.object({ email: z.string().nullable() })) });

/**
 * Finds the person behind a Customer.
 *
 * One mailbox is one person, so a guest and an Account with the same email are both here. An Order
 * of another Account stays with that Account, also if it has this email: the Claim has the same rule.
 */
export async function traceOf(container: MedusaContainer, customerId: string): Promise<Trace> {
  const sql = databaseOf(container);
  const idsFrom = async (
    query: string,
    bindings: Readonly<Record<string, string | Array<string>>>,
  ) => Rows.parse(await sql.raw(query, bindings)).rows.map(({ id }) => id);
  const { rows } = Person.parse(
    await sql.raw("select email from customer where id = :customerId", { customerId }),
  );
  const [person] = rows;
  if (person === undefined) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This Customer does not exist.");
  }
  const emails = person.email === null ? [] : [person.email.toLowerCase()];
  const known = await idsFrom(
    "select id from customer where id = :customerId or lower(email) = any(:emails)",
    { customerId, emails },
  );
  const orders = await idsFrom(
    `select o.id from "order" o left join customer c on c.id = o.customer_id
     where o.customer_id = any(:customers)
        or (lower(o.email) = any(:emails) and c.has_account is not true)`,
    { customers: known, emails },
  );
  // An Operator corrected the email of an Order, and its guest still has the wrong one.
  const mistyped = await idsFrom(
    `select c.id from customer c
     where not c.has_account and not c.id = any(:known)
       and c.id in (select customer_id from "order" where id = any(:orders))
       and not exists (
         select 1 from "order" o where o.customer_id = c.id and not o.id = any(:orders)
       )`,
    { known, orders },
  );
  const customers = [...known, ...mistyped];
  const carts = await idsFrom(
    `select c.id from cart c left join order_cart oc on oc.cart_id = c.id
     where c.customer_id = any(:customers) or lower(c.email) = any(:emails)
        or oc.order_id = any(:orders)`,
    { customers, emails, orders },
  );

  return { customers, orders, carts, emails };
}

/** What an Order that got old still says about its buyer, and a guest who did not come back since. */
export async function traceOfOrder(container: MedusaContainer, orderId: string): Promise<Trace> {
  const sql = databaseOf(container);
  const [{ rows: carts }, { rows: guests }] = [
    Rows.parse(
      await sql.raw("select cart_id as id from order_cart where order_id = :orderId", { orderId }),
    ),
    Rows.parse(
      await sql.raw(
        `select c.id from customer c join "order" o on o.customer_id = c.id
         where o.id = :orderId and not c.has_account and not exists (
           select 1 from "order" later where later.customer_id = c.id and later.created_at > o.created_at
         )`,
        { orderId },
      ),
    ),
  ];

  return {
    customers: guests.map(({ id }) => id),
    orders: [orderId],
    carts: carts.map(({ id }) => id),
    emails: [],
  };
}

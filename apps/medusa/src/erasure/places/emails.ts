import { z } from "@medusajs/framework/zod";
import { databaseOf } from "~/erasure/database";
import { place } from "~/erasure/place";

const Emails = z.object({
  rows: z.array(z.object({ to: z.string(), about: z.string().nullable(), sent: z.coerce.date() })),
});

/** An email can have another address than the person has now, so what it was about counts too. */
const THEIRS = `channel = 'email' and (lower("to") = any(:emails) or resource_id in (
  select unnest(cast(:orders as text[]))
  union select fulfillment_id from order_fulfillment where order_id = any(:orders)
  union select id from sync_record where order_id = any(:orders)
))`;

/** Medusa remembers the address of every email that it sent. */
export const emails = place("emails", {
  find: async (container, { emails: addresses, orders }) =>
    Emails.parse(
      await databaseOf(container).raw(
        `select "to", template as about, created_at as sent from notification
         where ${THEIRS} order by created_at`,
        { emails: addresses, orders },
      ),
    ).rows,
  empty: async (container, { emails: addresses, orders }) => {
    await databaseOf(container).raw(`delete from notification where ${THEIRS}`, {
      emails: addresses,
      orders,
    });
  },
});

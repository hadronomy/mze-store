import { z } from "@medusajs/framework/zod";
import type { MailKind } from "~/email/mail";
import { databaseOf } from "~/erasure/database";
import { dayOf, place } from "~/erasure/place";
import { parcelIdOf } from "~/parcels/parts";

const Emails = z.object({
  rows: z.array(z.object({ to: z.string(), about: z.string().nullable(), sent: z.coerce.date() })),
});

/** An email can have another address than the person has now, so what it was about counts too. */
const THEIRS = `channel = 'email' and (lower("to") = any(:emails) or resource_id in (
  select unnest(cast(:orders as text[]))
  union select ${parcelIdOf("part")} from fulfillment as part
    join order_fulfillment as link on link.fulfillment_id = part.id where link.order_id = any(:orders)
  union select id from sync_record where order_id = any(:orders)
))`;

/** What each kind of email is about, by the name that Medusa keeps. */
const ABOUT = new Map<string, string>(
  Object.entries({
    "order-confirmation": "La confirmación de un pedido",
    "on-its-way": "Un envío",
    "ready-in-shop": "Una recogida en la tienda",
    invoice: "Una factura",
    "credit-note": "Una factura rectificativa",
    "erasure-asked": "El borrado de tus datos",
    "erasure-stopped": "El borrado de tus datos",
  } satisfies Record<MailKind | "erasure-asked" | "erasure-stopped", string>),
);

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
  tell: ({ to, about, sent }) => [
    ["Enviado", dayOf(sent)],
    ["A", to],
    ["Sobre", ABOUT.get(about ?? "") ?? "Tu cuenta"],
  ],
  empty: async (container, { emails: addresses, orders }) => {
    await databaseOf(container).raw(`delete from notification where ${THEIRS}`, {
      emails: addresses,
      orders,
    });
  },
});

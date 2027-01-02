import type { MedusaContainer, NotificationDTO } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { readInvoice } from "~/invoice/read";
import type { writeErasureStopped } from "./erasure";
import { writeInvoice } from "./invoice";
import { writeOnItsWay } from "./on-its-way";
import { readOrder } from "./order";
import { writeConfirmation } from "./order-confirmation";
import { readParcel } from "./parcel";
import { writeReadyInShop } from "./ready-in-shop";

export const MAIL_KINDS = [
  "order-confirmation",
  "on-its-way",
  "ready-in-shop",
  "invoice",
  "credit-note",
] as const;
export type MailKind = (typeof MAIL_KINDS)[number];

/** What each kind of email is about. */
export const MAIL_SUBJECT = {
  "order-confirmation": "order",
  "on-its-way": "fulfillment",
  "ready-in-shop": "fulfillment",
  invoice: "invoice",
  "credit-note": "invoice",
} as const satisfies Record<MailKind, Subject["type"]>;

/** How far an email got. “sending” also covers the time between two tries. */
export const MAIL_STATE = {
  pending: "sending",
  success: "sent",
  failure: "failed",
} as const satisfies Record<NotificationDTO["status"], string>;

/** What an email is about: a whole Order, one parcel of it, or the Sync Record of an Invoice. */
export type Subject =
  | { readonly type: "order"; readonly id: string }
  | { readonly type: "fulfillment"; readonly id: string }
  | { readonly type: "invoice"; readonly id: string };

type Mail = (ReturnType<typeof writeConfirmation> | Awaited<ReturnType<typeof writeInvoice>>) & {
  readonly kind: MailKind;
  readonly to: string;
};

/**
 * What a Shopper needs to hear about a parcel now.
 *
 * One to collect is news when it is ready, and one to deliver is news when it
 * leaves. Before that, and after a cancellation, there is nothing to say.
 */
export const newsOf = ({
  isPickup,
  isShipped,
  isCancelled,
}: {
  readonly isPickup: boolean;
  readonly isShipped: boolean;
  readonly isCancelled: boolean;
}): "on-its-way" | "ready-in-shop" | undefined => {
  if (isCancelled) {
    return undefined;
  }
  if (isPickup) {
    return "ready-in-shop";
  }

  return isShipped ? "on-its-way" : undefined;
};

const Addressee = z.object({ email: z.string().nullish() });

async function writeInvoiceMail(
  container: MedusaContainer,
  syncId: string,
): Promise<Mail | undefined> {
  const { orderId, invoice } = await readInvoice(container, syncId);
  const {
    data: [order],
  } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph(
      { entity: "order", fields: ["email"], filters: { id: orderId } },
      { throwIfKeyNotFound: true },
    );

  const { email: to } = Addressee.parse(order);
  // The shop forgot the buyer, and an Operator gave money back after that.
  if (!to) {
    return undefined;
  }

  return {
    kind: invoice.kind === "invoice" ? "invoice" : "credit-note",
    to,
    ...(await writeInvoice(invoice)),
  };
}

/** Writes the email that a subject needs now, if any. */
export async function writeMail(
  container: MedusaContainer,
  { type, id }: Subject,
): Promise<Mail | undefined> {
  if (type === "order") {
    const order = await readOrder(container, id);

    return { kind: "order-confirmation", to: order.email, ...writeConfirmation(order) };
  }
  if (type === "invoice") {
    return writeInvoiceMail(container, id);
  }
  const parcel = await readParcel(container, id);
  const kind = newsOf({
    isPickup: parcel.shop !== undefined,
    isShipped: parcel.shippedAt !== undefined,
    isCancelled: parcel.isCancelled,
  });

  return (
    kind && {
      kind,
      to: parcel.order.email,
      ...{ "ready-in-shop": writeReadyInShop, "on-its-way": writeOnItsWay }[kind](parcel),
    }
  );
}

/**
 * An email as Medusa keeps it. `earlier` counts the ones that this one repeats.
 *
 * Medusa and Resend both refuse a second email with the same key. The count gives
 * the next email its own, and two clicks at once still send one.
 */
export const addressed = ({ kind, ...message }: Mail, { type, id }: Subject, earlier = 0) => ({
  channel: "email",
  template: kind,
  resource_id: id,
  resource_type: type,
  idempotency_key: [kind, id, ...(earlier > 0 ? [earlier + 1] : [])].join(":"),
  ...message,
  attachments: [...message.attachments],
});

/** A letter about an Erasure Request, as Medusa keeps it. Each request has one of each kind. */
export const aboutErasure = (
  kind: "erasure-asked" | "erasure-stopped" | "erasure-done",
  requestId: string,
  { to, content, attachments }: { readonly to: string } & ReturnType<typeof writeErasureStopped>,
) => ({
  channel: "email",
  template: kind,
  resource_id: requestId,
  resource_type: "erasure",
  idempotency_key: `${kind}:${requestId}`,
  to,
  content,
  attachments: [...attachments],
});

/** Every email about some subjects, the newest first. */
export const sentAbout = (
  container: MedusaContainer,
  ids: ReadonlyArray<string>,
): Promise<ReadonlyArray<NotificationDTO>> =>
  container
    .resolve(Modules.NOTIFICATION)
    .listNotifications({ resource_id: [...ids] }, { order: { created_at: "DESC" } });

/** The email that the shop wrote last, for any Order. */
export async function latestMail(container: MedusaContainer): Promise<NotificationDTO | undefined> {
  const [latest] = await container
    .resolve(Modules.NOTIFICATION)
    .listNotifications(
      { channel: "email", template: [...MAIL_KINDS] },
      { order: { created_at: "DESC" }, take: 1 },
    );

  return latest;
}

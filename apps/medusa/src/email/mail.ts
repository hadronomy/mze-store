import type { MedusaContainer, NotificationDTO } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { writeOnItsWay } from "./on-its-way";
import { readOrder } from "./order";
import { writeConfirmation } from "./order-confirmation";
import { readParcel } from "./parcel";
import { writeReadyInShop } from "./ready-in-shop";

export const MAIL_KINDS = ["order-confirmation", "on-its-way", "ready-in-shop"] as const;
export type MailKind = (typeof MAIL_KINDS)[number];

/** How far an email got. “sending” also covers the time between two tries. */
export const MAIL_STATE = {
  pending: "sending",
  success: "sent",
  failure: "failed",
} as const satisfies Record<NotificationDTO["status"], string>;

/** What an email is about: a whole Order, or one parcel of it. */
export type Subject =
  | { readonly type: "order"; readonly id: string }
  | { readonly type: "fulfillment"; readonly id: string };

type Mail = ReturnType<typeof writeConfirmation> & {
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
}): Exclude<MailKind, "order-confirmation"> | undefined => {
  if (isCancelled) {
    return undefined;
  }
  if (isPickup) {
    return "ready-in-shop";
  }

  return isShipped ? "on-its-way" : undefined;
};

/** Writes the email that a subject needs now, if any. */
export async function writeMail(
  container: MedusaContainer,
  { type, id }: Subject,
): Promise<Mail | undefined> {
  if (type === "order") {
    const order = await readOrder(container, id);

    return { kind: "order-confirmation", to: order.email, ...writeConfirmation(order) };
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

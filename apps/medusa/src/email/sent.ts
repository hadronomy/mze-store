import type { MedusaContainer, NotificationDTO } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

export const ORDER_CONFIRMATION = "order-confirmation";

/** Every Order Confirmation of one Order, the newest first. */
export const confirmationsOf = (
  container: MedusaContainer,
  orderId: string,
): Promise<ReadonlyArray<NotificationDTO>> =>
  container
    .resolve(Modules.NOTIFICATION)
    .listNotifications(
      { resource_id: orderId, template: ORDER_CONFIRMATION },
      { order: { created_at: "DESC" } },
    );

import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { readShop } from "~/checkout/shop";
import { readOrder } from "./order";
import type { Order } from "./order";

/** What an Operator prepared for a Shopper: a whole Order, or a part of it. */
export interface Parcel {
  readonly id: string;
  readonly order: Order;
  readonly preparedAt: Date;
  readonly shippedAt: Date | undefined;
  readonly handedOverAt: Date | undefined;
  readonly isCancelled: boolean;
  /** Where the shop is, when the Shopper collects the parcel there. */
  readonly shop: ReadonlyArray<string> | undefined;
  /** What is inside, with the quantity that is inside. */
  readonly lines: Order["lines"];
  readonly isWholeOrder: boolean;
  /** The page of the carrier for this parcel. */
  readonly trackingUrl: string | undefined;
}

const Moment = z.coerce.date().nullish();

const Prepared = z.object({
  created_at: z.coerce.date(),
  shipped_at: Moment,
  delivered_at: Moment,
  canceled_at: Moment,
  shipping_option_id: z.string(),
  order: z.object({ id: z.string() }),
  items: z.array(z.object({ line_item_id: z.string(), quantity: z.coerce.number() })),
  // The admin stores "#" for a parcel without a page.
  labels: z.array(z.object({ tracking_url: z.httpUrl().optional().catch(undefined) })),
});

export async function readParcel(
  container: MedusaContainer,
  fulfillmentId: string,
): Promise<Parcel> {
  const {
    data: [stored],
  } = await container.resolve(ContainerRegistrationKeys.QUERY).graph(
    {
      entity: "fulfillment",
      fields: [
        "created_at",
        "shipped_at",
        "delivered_at",
        "canceled_at",
        "shipping_option_id",
        "order.id",
        "items.line_item_id",
        "items.quantity",
        "labels.tracking_url",
      ],
      filters: { id: fulfillmentId },
    },
    { throwIfKeyNotFound: true },
  );
  const parcel = Prepared.parse(stored);
  const inside = new Map(parcel.items.map((item) => [item.line_item_id, item.quantity]));
  const [order, shop] = await Promise.all([
    readOrder(container, parcel.order.id),
    readShop(container, parcel.shipping_option_id),
  ]);

  return {
    id: fulfillmentId,
    order,
    preparedAt: parcel.created_at,
    shippedAt: parcel.shipped_at ?? undefined,
    handedOverAt: parcel.delivered_at ?? undefined,
    isCancelled: Boolean(parcel.canceled_at),
    shop,
    lines: order.lines.flatMap((line) => {
      const quantity = inside.get(line.id);

      return quantity === undefined ? [] : [{ ...line, quantity }];
    }),
    isWholeOrder: order.lines.every(({ id, quantity }) => inside.get(id) === quantity),
    trackingUrl: parcel.labels.find(({ tracking_url: url }) => url)?.tracking_url,
  };
}

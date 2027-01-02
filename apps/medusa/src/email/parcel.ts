import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { AddressSchema, addressLines, readShop } from "~/checkout/shop";
import { partIdsOf } from "~/parcels/parts";
import { readOrder } from "./order";
import type { Order } from "./order";

/** What an Operator prepared for a Shopper: a whole Order, a part of it, or several Orders. */
export interface Parcel {
  readonly id: string;
  readonly orders: readonly [Order, ...ReadonlyArray<Order>];
  readonly preparedAt: Date;
  readonly shippedAt: Date | undefined;
  readonly handedOverAt: Date | undefined;
  readonly isCancelled: boolean;
  /** Where a Carrier brings it. One entry for each line. */
  readonly home: ReadonlyArray<string>;
  /** Where the shop is, when the Shopper collects the parcel there. */
  readonly shop: ReadonlyArray<string> | undefined;
  /** What is inside, with the quantity that is inside. */
  readonly lines: Order["lines"];
  /** Nothing of these Orders is missing. */
  readonly isComplete: boolean;
  /** The page of the carrier for this parcel. */
  readonly trackingUrl: string | undefined;
}

const Moment = z.coerce.date().nullish();

const Part = z.object({
  created_at: z.coerce.date(),
  shipped_at: Moment,
  delivered_at: Moment,
  canceled_at: Moment,
  shipping_option_id: z.string(),
  delivery_address: AddressSchema.extend({
    first_name: z.string().nullish(),
    last_name: z.string().nullish(),
  }).nullish(),
  order: z.object({ id: z.string() }),
  items: z.array(z.object({ line_item_id: z.string(), quantity: z.coerce.number() })),
  // The admin stores "#" for a parcel without a page.
  labels: z.array(z.object({ tracking_url: z.httpUrl().optional().catch(undefined) })),
});

/** When all of it was so. Nothing while a part still waits. */
const whenAll = (moments: ReadonlyArray<Date | null | undefined>): Date | undefined =>
  moments.every(Boolean) ? (moments.at(-1) ?? undefined) : undefined;

export async function readParcel(container: MedusaContainer, parcelId: string): Promise<Parcel> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph(
    {
      entity: "fulfillment",
      fields: [
        "created_at",
        "shipped_at",
        "delivered_at",
        "canceled_at",
        "shipping_option_id",
        "delivery_address.*",
        "order.id",
        "items.line_item_id",
        "items.quantity",
        "labels.tracking_url",
      ],
      filters: { id: [...(await partIdsOf(container, [parcelId]))] },
      pagination: { order: { created_at: "ASC" } },
    },
    { throwIfKeyNotFound: true },
  );
  const all = z.tuple([Part], Part).parse(data);
  const [present, ...others] = all.filter((part) => !part.canceled_at);
  // A cancelled Parcel still says what it was.
  const [first, ...rest] = present ? [present, ...others] : all;
  const parts = [first, ...rest];
  const inside = new Map(
    parts.flatMap(({ items }) => items.map((item) => [item.line_item_id, item.quantity] as const)),
  );
  const [order, more, shop] = await Promise.all([
    readOrder(container, first.order.id),
    Promise.all(rest.map((part) => readOrder(container, part.order.id))),
    readShop(container, first.shipping_option_id),
  ]);
  const lines = [order, ...more].flatMap((each) => each.lines);
  const { delivery_address: to } = first;

  return {
    id: parcelId,
    orders: [order, ...more],
    preparedAt: first.created_at,
    shippedAt: whenAll(parts.map((part) => part.shipped_at)),
    handedOverAt: whenAll(parts.map((part) => part.delivered_at)),
    isCancelled: present === undefined,
    home: addressLines([to?.first_name, to?.last_name].filter(Boolean).join(" "), to),
    shop,
    lines: lines.flatMap((line) => {
      const quantity = inside.get(line.id);

      return quantity === undefined ? [] : [{ ...line, quantity }];
    }),
    isComplete: lines.every(({ id, quantity }) => inside.get(id) === quantity),
    trackingUrl: first.labels.find(({ tracking_url: url }) => url)?.tracking_url,
  };
}

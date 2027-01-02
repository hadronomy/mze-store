import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Offer } from "@mze-store/catalog";
import { AddressSchema, addressLines } from "~/checkout/shop";
import { Known } from "./known";
import type { Label, OrderToPack, ParcelsResponse, ParcelToSend, Receiver } from "./types";

const Ids = z.object({ rows: z.array(z.object({ id: z.string() })) });

/** Whether a Shipping Option brings a Parcel home. An Operator can delete one that Orders still use. */
const isDelivery = (option: string) => `exists (
  select from shipping_option
  join service_zone on service_zone.id = shipping_option.service_zone_id
  join fulfillment_set on fulfillment_set.id = service_zone.fulfillment_set_id
  where shipping_option.id = ${option} and fulfillment_set.type = 'shipping'
)`;

const IS_ORDER_DELIVERY = `exists (
  select from order_shipping as choice
  join order_shipping_method as method on method.id = choice.shipping_method_id
  where choice.order_id = "order".id and choice.version = "order".version
    and choice.deleted_at is null and ${isDelivery("method.shipping_option_id")}
)`;

/** A paid Order with something left to send, and nobody cancelled it. */
const TO_PACK = `
  "order".canceled_at is null and "order".deleted_at is null and not "order".is_draft_order
  and ${IS_ORDER_DELIVERY}
  and exists (
    select from order_item as item
    join order_line_item as line on line.id = item.item_id
    where item.order_id = "order".id and item.version = "order".version
      and item.deleted_at is null and line.requires_shipping
      and item.fulfilled_quantity + item.written_off_quantity < item.quantity
  )
  and not exists (
    select from order_payment_collection as link
    join payment_collection as payment on payment.id = link.payment_collection_id
    where link.order_id = "order".id and link.deleted_at is null
      and payment.status not in ('completed', 'canceled')
  )`;

const idsOf = async (container: MedusaContainer, sql: string, orderId: string | null) =>
  Ids.parse(
    await container.resolve(ContainerRegistrationKeys.PG_CONNECTION).raw(sql, { orderId }),
  ).rows.map(({ id }) => id);

const Count = z.coerce.number();
const Address = AddressSchema.extend({
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  phone: z.string().nullish(),
});

const Order = z.object({
  id: z.string(),
  display_id: Count,
  created_at: z.coerce.date(),
  shipping_address: Address.nullish(),
  items: z.array(
    z.object({
      id: z.string(),
      product_title: z.string().nullish(),
      title: z.string(),
      variant_title: z.string().nullish(),
      thumbnail: z.string().nullish(),
      requires_shipping: z.boolean(),
      quantity: Count,
      detail: z.object({ fulfilled_quantity: Count, written_off_quantity: Count }),
    }),
  ),
});

const Moment = z.coerce.date().nullish();
const Stored = z.object({
  id: z.string(),
  created_at: z.coerce.date(),
  shipped_at: Moment,
  delivered_at: Moment,
  delivery_address: Address.nullish(),
  order: z.object({ id: z.string(), display_id: Count }),
  items: z.array(z.object({ line_item_id: z.string(), quantity: Count })),
  labels: z.array(z.object({ tracking_number: z.string(), tracking_url: z.string() })),
});

const receiverOf = (address: z.infer<typeof Address> | null | undefined): Receiver => {
  const name = [address?.first_name, address?.last_name].filter(Boolean).join(" ");

  return {
    name,
    address: addressLines("", address),
    city: address?.city ?? "",
    postal_code: address?.postal_code ?? "",
    phone: address?.phone ?? null,
  };
};

/** The form of Medusa stores "#" when there is no page. */
const labelOf = ([label]: z.infer<typeof Stored>["labels"]): Label | null => {
  if (!label) {
    return null;
  }
  const { tracking_number: number, tracking_url: url } = label;
  const page = z.httpUrl().safeParse(url).data ?? null;

  return { number, page, carrier: (page && Known.recognise(page).found[0]?.carrier) || null };
};

/** The Orders that an Operator can pack now: all of them, or only this one. The oldest comes first. */
export async function readToPack(
  container: MedusaContainer,
  orderId: string | null = null,
): Promise<ReadonlyArray<OrderToPack>> {
  const ids = await idsOf(
    container,
    `select id from "order"
     where ${TO_PACK} and id = coalesce(cast(:orderId as text), id)`,
    orderId,
  );
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: ["id", "display_id", "created_at", "shipping_address.*", "items.*", "items.detail.*"],
    filters: { id: ids },
    pagination: { order: { created_at: "ASC" } },
  });

  return z
    .array(Order)
    .parse(data)
    .map(({ items, ...order }) => ({
      order_id: order.id,
      order_number: order.display_id,
      placed_at: order.created_at.toISOString(),
      receiver: receiverOf(order.shipping_address),
      is_rest: items.some(({ detail }) => detail.fulfilled_quantity > 0),
      lines: items.flatMap(({ detail, ...item }) => {
        const quantity = item.quantity - detail.fulfilled_quantity - detail.written_off_quantity;

        return item.requires_shipping && quantity > 0
          ? [
              {
                id: item.id,
                name: item.product_title ?? item.title,
                variant:
                  !item.variant_title || Offer.isOnlyForm(item.variant_title)
                    ? null
                    : item.variant_title,
                picture: item.thumbnail ?? null,
                quantity,
              },
            ]
          : [];
      }),
    }));
}

const WHICH = {
  /** In a box, and still in the shop. */
  packed: "parcel.shipped_at is null and parcel.delivered_at is null",
  on_the_way: "parcel.shipped_at is not null and parcel.delivered_at is null",
  all: "true",
} as const;

/** The Parcels for a Carrier. Nobody cancelled them. The oldest comes first. */
export async function readParcels(
  container: MedusaContainer,
  which: keyof typeof WHICH,
  orderId: string | null = null,
): Promise<ReadonlyArray<ParcelToSend>> {
  const ids = await idsOf(
    container,
    `select parcel.id from fulfillment as parcel
     join order_fulfillment as link on link.fulfillment_id = parcel.id and link.deleted_at is null
     where parcel.canceled_at is null and parcel.deleted_at is null and ${WHICH[which]}
       and ${isDelivery("parcel.shipping_option_id")}
       and link.order_id = coalesce(cast(:orderId as text), link.order_id)`,
    orderId,
  );
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "fulfillment",
    fields: [
      "id",
      "created_at",
      "shipped_at",
      "delivered_at",
      "delivery_address.*",
      "order.id",
      "order.display_id",
      "items.line_item_id",
      "items.quantity",
      "labels.tracking_number",
      "labels.tracking_url",
    ],
    filters: { id: ids },
    pagination: { order: { created_at: "ASC" } },
  });

  return z
    .array(Stored)
    .parse(data)
    .map(({ order, ...parcel }) => ({
      id: parcel.id,
      order_id: order.id,
      order_number: order.display_id,
      receiver: receiverOf(parcel.delivery_address),
      things: parcel.items.reduce((sum, { quantity }) => sum + quantity, 0),
      label: labelOf(parcel.labels),
      packed_at: parcel.created_at.toISOString(),
      taken_at: parcel.shipped_at?.toISOString() ?? null,
      delivered_at: parcel.delivered_at?.toISOString() ?? null,
    }));
}

const IsThere = z.object({ rows: z.tuple([z.object({ is_there: z.boolean() })]) });

/** Whether a Carrier brings this Order, and not the Shopper themselves. */
export const isForCarrier = async (container: MedusaContainer, orderId: string): Promise<boolean> =>
  IsThere.parse(
    await container
      .resolve(ContainerRegistrationKeys.PG_CONNECTION)
      .raw(
        `select exists (select from "order" where id = :orderId and ${IS_ORDER_DELIVERY}) as is_there`,
        { orderId },
      ),
  ).rows[0].is_there;

/** Everything that waits for an Operator or a Carrier. */
export async function readBoard(container: MedusaContainer): Promise<ParcelsResponse> {
  const [toPack, packed, onTheWay] = await Promise.all([
    readToPack(container),
    readParcels(container, "packed"),
    readParcels(container, "on_the_way"),
  ]);

  return { to_pack: toPack, packed, on_the_way: onTheWay };
}

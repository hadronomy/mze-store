import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Offer } from "@mze-store/catalog";
import { Array } from "effect";
import { readProposals } from "~/carriers/rules";
import type { Propose } from "~/carriers/rules";
import { AddressSchema, addressLines, streetOf } from "~/checkout/shop";
import { Known, serviceTitleOf } from "./known";
import { madeOf, parcelIdOf, PartOfSchema } from "./parts";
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

const idsOf = async (
  container: MedusaContainer,
  sql: string,
  ids: ReadonlyArray<string> | null = null,
) =>
  Ids.parse(
    await container
      .resolve(ContainerRegistrationKeys.PG_CONNECTION)
      .raw(sql, { ids: ids && [...ids] }),
  ).rows.map(({ id }) => id);

const Count = z.coerce.number();
const Address = AddressSchema.extend({
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  phone: z.string().nullish(),
});

const Weight = z.number().nullish();

const Order = z.object({
  id: z.string(),
  display_id: Count,
  email: z.string().nullish(),
  created_at: z.coerce.date(),
  shipping_total: Count,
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
      // A Product can go away after somebody bought it.
      variant: z
        .object({ weight: Weight, product: z.object({ weight: Weight }).nullish() })
        .nullish(),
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
  metadata: PartOfSchema,
  delivery_address: Address.nullish(),
  order: z.object({ id: z.string(), display_id: Count, email: z.string().nullish() }),
  items: z.array(z.object({ line_item_id: z.string(), quantity: Count })),
  labels: z.array(z.object({ tracking_number: z.string(), tracking_url: z.string() })),
});

const receiverOf = (address: z.infer<typeof Address> | null | undefined): Receiver => {
  const name = [address?.first_name, address?.last_name].filter(Boolean).join(" ");

  return {
    name,
    street: streetOf(address),
    address: addressLines("", address),
    city: address?.city ?? "",
    postal_code: address?.postal_code ?? "",
    phone: address?.phone ?? null,
  };
};

/** The form of Medusa stores "#" when there is no page. */
const labelOf = (part: z.infer<typeof Stored>): Label | null => {
  const [label] = part.labels;
  if (!label) {
    return null;
  }
  const made = madeOf(part);
  const { tracking_number: number, tracking_url: url } = label;
  const page = z.httpUrl().safeParse(url).data ?? null;

  return {
    number,
    page,
    carrier: made?.carrier ?? ((page && Known.recognise(page).found[0]?.carrier) || null),
    made: made && {
      service: serviceTitleOf(made.carrier, made.service),
      code: made.service,
      boxes: made.grams,
    },
  };
};

/** The sum, when everything has a weight. A sum without one of them would be a wrong number. */
const weightOf = (
  lines: ReadonlyArray<{ readonly grams: number | null; readonly quantity: number }>,
): number | null =>
  lines.reduce<number | null>(
    (sum, { grams, quantity }) =>
      sum === null || grams === null ? null : sum + Math.round(grams * quantity),
    0,
  );

/** The Orders that an Operator can pack now: all of them, or only these. The oldest comes first. */
export async function readToPack(
  container: MedusaContainer,
  orderIds: ReadonlyArray<string> | null = null,
): Promise<ReadonlyArray<OrderToPack>> {
  const [propose, ids] = await Promise.all([
    readProposals(container),
    idsOf(
      container,
      `select id from "order"
       where ${TO_PACK} and (cast(:ids as text[]) is null or id = any(:ids))`,
      orderIds,
    ),
  ]);
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "email",
      "created_at",
      "shipping_total",
      "shipping_address.*",
      "items.*",
      "items.detail.*",
      "items.variant.weight",
      "items.variant.product.weight",
    ],
    filters: { id: ids },
    pagination: { order: { created_at: "ASC" } },
  });

  return z
    .array(Order)
    .parse(data)
    .map(({ items, ...order }) => {
      const left = items.flatMap(({ detail, ...item }) => {
        const quantity = item.quantity - detail.fulfilled_quantity - detail.written_off_quantity;

        return item.requires_shipping && quantity > 0
          ? [
              {
                line: {
                  id: item.id,
                  name: item.product_title ?? item.title,
                  variant:
                    !item.variant_title || Offer.isOnlyForm(item.variant_title)
                      ? null
                      : item.variant_title,
                  picture: item.thumbnail ?? null,
                  quantity,
                },
                quantity,
                // People write 0 in a form that wants a number.
                grams: item.variant?.weight || item.variant?.product?.weight || null,
              },
            ]
          : [];
      });

      return {
        order_id: order.id,
        order_number: order.display_id,
        placed_at: order.created_at.toISOString(),
        email: order.email?.toLowerCase() ?? null,
        is_shipping_paid: order.shipping_total > 0,
        receiver: receiverOf(order.shipping_address),
        proposal: propose(order.shipping_address?.postal_code ?? ""),
        is_rest: items.some(({ detail }) => detail.fulfilled_quantity > 0),
        lines: left.map(({ line }) => line),
        weight: weightOf(left),
      };
    });
}

const WHICH = {
  /** In the shop, or on the way. */
  open: "part.delivered_at is null",
  /** With something of these Orders in it. */
  of_order: "link.order_id = any(:ids)",
} as const;

/** The moment when the last of them happened. Nothing while one of them still waits. */
const lastOf = (moments: ReadonlyArray<Date | null | undefined>): string | null => {
  const happened = moments.flatMap((moment) => (moment ? [moment.getTime()] : []));

  return happened.length === moments.length ? new Date(Math.max(...happened)).toISOString() : null;
};

const parcelOf = (
  propose: Propose,
  id: string,
  [first, ...others]: Array.NonEmptyReadonlyArray<z.infer<typeof Stored>>,
): ParcelToSend => {
  const orderOf = ({ order, items }: typeof first) => ({
    order_id: order.id,
    order_number: order.display_id,
    things: items.reduce((sum, { quantity }) => sum + quantity, 0),
  });
  const parts = [first, ...others];

  return {
    id,
    orders: [orderOf(first), ...others.map(orderOf)],
    email: first.order.email?.toLowerCase() ?? null,
    receiver: receiverOf(first.delivery_address),
    proposal: propose(first.delivery_address?.postal_code ?? ""),
    label: labelOf(first),
    packed_at: first.created_at.toISOString(),
    taken_at: lastOf(parts.map((part) => part.shipped_at)),
    delivered_at: lastOf(parts.map((part) => part.delivered_at)),
  };
};

/** The Parcels for a Carrier. Nobody cancelled them. The oldest comes first. */
export async function readParcels(
  container: MedusaContainer,
  which: keyof typeof WHICH,
  orderIds: ReadonlyArray<string> | null = null,
): Promise<ReadonlyArray<ParcelToSend>> {
  const propose = await readProposals(container);
  const ids = await idsOf(
    container,
    `select whole.id from fulfillment as whole
     where whole.canceled_at is null and whole.deleted_at is null
       and ${parcelIdOf("whole")} in (
         select ${parcelIdOf("part")} from fulfillment as part
         join order_fulfillment as link on link.fulfillment_id = part.id and link.deleted_at is null
         where part.canceled_at is null and part.deleted_at is null and ${WHICH[which]}
           and ${isDelivery("part.shipping_option_id")}
       )`,
    orderIds,
  );
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "fulfillment",
    fields: [
      "id",
      "created_at",
      "shipped_at",
      "delivered_at",
      "metadata",
      "delivery_address.*",
      "order.id",
      "order.display_id",
      "order.email",
      "items.line_item_id",
      "items.quantity",
      "labels.tracking_number",
      "labels.tracking_url",
    ],
    filters: { id: ids },
    pagination: { order: { created_at: "ASC" } },
  });
  const parcels = Array.groupBy(
    z.array(Stored).parse(data),
    ({ id, metadata }) => metadata?.parcel_id ?? id,
  );

  return Object.entries(parcels).map(([id, parts]) => parcelOf(propose, id, parts));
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
  const [toPack, open] = await Promise.all([readToPack(container), readParcels(container, "open")]);

  return {
    to_pack: toPack,
    packed: open.filter((parcel) => parcel.taken_at === null),
    on_the_way: open.filter((parcel) => parcel.taken_at !== null),
  };
}

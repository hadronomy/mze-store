import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Offer } from "@mze-store/catalog";
import { CANARIAS_PROVINCES } from "~/territory/spain";

/** An Order as its Shopper sees it. Every price has its tax inside. */
export interface Order {
  readonly id: string;
  readonly email: string;
  readonly number: number;
  readonly firstName: string;
  readonly placedAt: Date;
  readonly currency: string;
  readonly lines: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    /** The Variant, when the Product has more than one. */
    readonly variant: string | undefined;
    readonly quantity: number;
    readonly price: number;
    readonly picture: string | undefined;
  }>;
  /** Where the Shopper lives. One entry for each line. */
  readonly home: ReadonlyArray<string>;
  readonly delivery: {
    readonly name: string;
    readonly price: number;
    /** Where the shop is, when the Shopper collects the Order there. */
    readonly shop: ReadonlyArray<string> | undefined;
  };
  readonly total: number;
  readonly tax: {
    readonly name: string;
    readonly amount: number;
    /** Only when everything in the Order has the same rate. */
    readonly rate: number | undefined;
  };
}

const Text = z.string().nullish();
const Amount = z.coerce.number();
const TaxLines = z.array(z.object({ rate: Amount }));
const Address = z.object({ address_1: Text, address_2: Text, postal_code: Text, city: Text });

/**
 * What an email needs from an Order. Medusa types each of these as optional, but
 * a Cart without them never becomes an Order. See `~/checkout/readiness`.
 */
const PlacedOrder = z.object({
  display_id: z.coerce.number(),
  email: z.string(),
  created_at: z.coerce.date(),
  currency_code: z.string(),
  total: Amount,
  tax_total: Amount,
  items: z.array(
    z.object({
      id: z.string(),
      product_title: z.string(),
      variant_title: z.string(),
      quantity: Amount,
      total: Amount,
      thumbnail: Text,
      tax_lines: TaxLines,
    }),
  ),
  shipping_methods: z.tuple([
    z.object({
      name: z.string(),
      total: Amount,
      shipping_option_id: z.string(),
      tax_lines: TaxLines,
    }),
  ]),
  shipping_address: Address.extend({
    first_name: z.string(),
    last_name: z.string(),
    province: z.string(),
  }),
});

const Origin = z.object({
  service_zone: z.object({
    fulfillment_set: z.object({
      type: z.string(),
      location: z.object({
        address: Address.nullish(),
        metadata: z.object({ opening_hours: z.string().optional() }).nullish(),
      }),
    }),
  }),
});

const joined = (parts: ReadonlyArray<string | null | undefined>, separator: string) =>
  parts.filter(Boolean).join(separator);

const addressLines = (name: string, address: z.infer<typeof Address> | null | undefined) =>
  [
    name,
    joined([address?.address_1, address?.address_2], ", "),
    joined([address?.postal_code, address?.city], " "),
  ].filter(Boolean);

const CANARIAS: ReadonlySet<string> = new Set(CANARIAS_PROVINCES);

/** Where the shop is and when it is open, when a Shipping Option is a pickup. Nothing for a delivery. */
export async function readShop(
  container: MedusaContainer,
  shippingOptionId: string,
): Promise<ReadonlyArray<string> | undefined> {
  const {
    data: [option],
  } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "shipping_option",
    fields: [
      "service_zone.fulfillment_set.type",
      "service_zone.fulfillment_set.location.metadata",
      "service_zone.fulfillment_set.location.address.*",
    ],
    filters: { id: shippingOptionId },
    // An Operator can delete a zone while its Orders are on their way.
    withDeleted: true,
  });
  const { type, location } = Origin.parse(option).service_zone.fulfillment_set;

  const hours = location.metadata?.opening_hours?.split("\n").filter(Boolean) ?? [];

  return type === "pickup"
    ? [...addressLines("MIZONA ECOLÓGICA", location.address), ...hours]
    : undefined;
}

export async function readOrder(container: MedusaContainer, orderId: string): Promise<Order> {
  const {
    data: [stored],
  } = await container.resolve(ContainerRegistrationKeys.QUERY).graph(
    {
      entity: "order",
      fields: [
        "display_id",
        "email",
        "created_at",
        "currency_code",
        "total",
        "tax_total",
        "items.*",
        "items.total",
        "items.tax_lines.rate",
        "shipping_methods.*",
        "shipping_methods.total",
        "shipping_methods.tax_lines.rate",
        "shipping_address.*",
      ],
      filters: { id: orderId },
    },
    { throwIfKeyNotFound: true },
  );
  const order = PlacedOrder.parse(stored);
  const {
    items,
    shipping_methods: [method],
    shipping_address: home,
  } = order;
  const [rate, ...otherRates] = new Set(
    [...items, method].flatMap(({ tax_lines: lines }) => lines.map((line) => line.rate)),
  );

  return {
    id: orderId,
    email: order.email,
    number: order.display_id,
    firstName: home.first_name,
    placedAt: order.created_at,
    currency: order.currency_code,
    lines: items.map((item) => ({
      id: item.id,
      name: item.product_title,
      variant: Offer.isOnlyForm(item.variant_title) ? undefined : item.variant_title,
      quantity: item.quantity,
      price: item.total,
      picture: item.thumbnail ?? undefined,
    })),
    home: addressLines(`${home.first_name} ${home.last_name}`, home),
    delivery: {
      name: method.name,
      price: method.total,
      shop: await readShop(container, method.shipping_option_id),
    },
    total: order.total,
    tax: {
      // The law names the tax by the place, whatever an Operator calls the rate.
      name: CANARIAS.has(home.province) ? "IGIC" : "IVA",
      amount: order.tax_total,
      rate: otherRates.length > 0 ? undefined : rate,
    },
  };
}

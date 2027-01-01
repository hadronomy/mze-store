import type { MedusaContainer, PaymentDTO } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { Offer } from "@mze-store/catalog";
import { OperationRefused, OperationSchema } from "@mze-store/odoo-bridge";
import type { Operation, OperationEncoded, OperationKind } from "@mze-store/odoo-bridge";
import { Schema } from "effect";
import { isDeepStrictEqual } from "node:util";
import { AddressSchema, readShop } from "~/checkout/shop";
import { BuyerMetadataSchema } from "~/checkout/tax-id";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import type { Sync } from "~/modules/odoo/service";
import { labelOf } from "~/payment/label";
import { shareCents, writeCents } from "./cents";

/*
 * What Medusa tells Odoo about each thing that happened to an Order.
 *
 * All of it comes from Medusa's own records, so a request can be written long
 * after the event that it is about.
 */

type RequestOf<Kind extends OperationKind> = Extract<
  OperationEncoded,
  { readonly kind: Kind }
>["request"];
type OrderRequest = RequestOf<"order">;
type Contact = OrderRequest["customer"];

const Text = z.string().nullish();
const Amount = z.coerce.number();
const TaxLines = z.array(z.object({ rate: Amount }));

const PostalAddress = AddressSchema.extend({
  first_name: Text,
  last_name: Text,
  company: Text,
  phone: Text,
  province: Text,
  country_code: z.string(),
});

const PaidOrder = z.object({
  display_id: z.coerce.number(),
  email: Text,
  currency_code: z.string(),
  items: z.array(
    z.object({
      variant_id: Text,
      product_title: z.string(),
      variant_title: z.string(),
      quantity: Amount,
      total: Amount,
      tax_lines: TaxLines,
    }),
  ),
  shipping_methods: z.array(
    z.object({
      name: z.string(),
      total: Amount,
      shipping_option_id: z.string(),
      tax_lines: TaxLines,
    }),
  ),
  shipping_address: PostalAddress,
  billing_address: PostalAddress.extend({ metadata: BuyerMetadataSchema }).nullish(),
  payment_collections: z.array(
    z.object({
      payments: z.array(z.object({ id: z.string(), captured_at: z.coerce.date().nullish() })),
    }),
  ),
});

/** The day in the shop, as `2027-01-31`. */
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Atlantic/Canary" });

async function readOne(
  container: MedusaContainer,
  entity: "fulfillment" | "order",
  id: string,
  fields: ReadonlyArray<string>,
) {
  const {
    data: [stored],
  } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity, fields: [...fields], filters: { id } }, { throwIfKeyNotFound: true });

  return stored;
}

/** The Odoo Integration Key of each Variant. An Operator can also make a Variant by hand, and that one has none. */
async function keysOf(container: MedusaContainer, variantIds: ReadonlyArray<string>) {
  const mappings = await container
    .resolve<CatalogModuleService>(CATALOG_MODULE)
    .listCatalogMappings({ kind: "variant", medusa_id: [...variantIds] });
  const keys = new Map(mappings.map(({ medusa_id: id, odoo_key: key }) => [id, key]));

  return (variantId: string | null | undefined, name: string): string => {
    const key = keys.get(variantId ?? "");
    if (key === undefined) {
      throw new OperationRefused({
        code: "unknown_product",
        reason: `“${name}” did not come from Odoo, so Odoo cannot sell it.`,
      });
    }

    return key;
  };
}

const contactOf = (address: z.infer<typeof PostalAddress>, email: string | null): Contact => ({
  name: address.company || [address.first_name, address.last_name].filter(Boolean).join(" "),
  street: address.address_1 ?? "",
  street2: address.address_2 || null,
  zip: address.postal_code ?? "",
  city: address.city ?? "",
  province: address.province?.split("-").at(-1)?.toUpperCase() ?? null,
  country: address.country_code.toUpperCase(),
  phone: address.phone || null,
  email,
  tax_id: null,
});

const rateOf = (lines: z.infer<typeof TaxLines>) =>
  String(lines.reduce((sum, { rate }) => sum + rate, 0));

const describePayment = async (
  payment: PaymentDTO,
  at: Date | string,
): Promise<OrderRequest["payment"]> => ({
  on: day.format(new Date(at)),
  label: await labelOf(payment),
  // The ID that the provider gave it, because that one is on the bank statement.
  reference: z.object({ id: z.string() }).catch({ id: payment.id }).parse(payment.data).id,
});

async function orderRequest(container: MedusaContainer, { key: id }: Sync): Promise<OrderRequest> {
  const order = PaidOrder.parse(
    await readOne(container, "order", id, [
      "display_id",
      "email",
      "currency_code",
      // Medusa works out the totals of the lines only together with this one.
      "total",
      "items.*",
      "items.total",
      "items.tax_lines.rate",
      "shipping_methods.*",
      "shipping_methods.total",
      "shipping_methods.tax_lines.rate",
      "shipping_address.*",
      "billing_address.*",
      "payment_collections.payments.id",
      "payment_collections.payments.captured_at",
    ]),
  );
  const payments = await container.resolve(Modules.PAYMENT).listPayments({
    id: order.payment_collections
      .flatMap((collection) => collection.payments)
      .flatMap((payment) => (payment.captured_at ? [payment.id] : [])),
  });
  const [payment] = payments;
  if (!payment) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Order ${order.display_id} is not paid.`);
  }

  const keyOf = await keysOf(
    container,
    order.items.flatMap(({ variant_id: variantId }) => variantId ?? []),
  );
  const paid = payments.reduce((sum, { amount }) => sum + Number(amount), 0);
  const cents = shareCents(
    [...order.items, ...order.shipping_methods].map(({ total }) => total),
    paid,
  );
  if (cents === undefined) {
    throw new OperationRefused({
      code: "total_differs",
      reason: `The Shopper paid ${paid.toFixed(2)}, and the lines of the Order do not add up to that.`,
    });
  }
  const totalOf = (index: number) => writeCents(cents[index] ?? 0);

  const [first, ...rest] = [
    ...order.items.map((item, index) => ({
      integration_key: keyOf(item.variant_id, item.product_title),
      name: Offer.isOnlyForm(item.variant_title)
        ? item.product_title
        : `${item.product_title} · ${item.variant_title}`,
      quantity: item.quantity,
      tax_rate: rateOf(item.tax_lines),
      total: totalOf(index),
    })),
    ...order.shipping_methods.map((method, index) => ({
      integration_key: null,
      name: method.name,
      quantity: 1,
      tax_rate: rateOf(method.tax_lines),
      total: totalOf(order.items.length + index),
    })),
  ];
  if (!first) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Order ${order.display_id} is empty.`);
  }

  const email = order.email ?? null;
  const home = contactOf(order.shipping_address, email);
  const { billing_address: buyer } = order;
  const customer = buyer
    ? { ...contactOf(buyer, email), tax_id: buyer.metadata?.tax_id ?? null }
    : home;
  // Odoo keeps one contact for a buyer who also gets the Parcel, and two for others.
  const isSamePlace = isDeepStrictEqual({ ...customer, tax_id: null }, home);
  const isPickup =
    (await readShop(container, order.shipping_methods[0]?.shipping_option_id ?? "")) !== undefined;

  return {
    id,
    number: String(order.display_id),
    currency: order.currency_code.toUpperCase(),
    customer,
    deliver_to: isPickup ? null : isSamePlace ? customer : home,
    lines: [first, ...rest],
    total: writeCents(cents.reduce((sum, amount) => sum + amount, 0)),
    payment: await describePayment(payment, payment.captured_at ?? new Date()),
  };
}

const Left = z.object({
  items: z.array(z.object({ line_item_id: z.string(), quantity: Amount })),
});
const Bought = z.object({
  items: z.array(z.object({ id: z.string(), variant_id: Text, product_title: z.string() })),
});

async function parcelRequest(
  container: MedusaContainer,
  { key: id, order_id }: Sync,
): Promise<RequestOf<"parcel">> {
  const [parcel, order] = await Promise.all([
    readOne(container, "fulfillment", id, ["items.line_item_id", "items.quantity"]),
    readOne(container, "order", order_id, ["items.id", "items.variant_id", "items.product_title"]),
  ]);
  const bought = new Map(Bought.parse(order).items.map((item) => [item.id, item]));
  const keyOf = await keysOf(
    container,
    [...bought.values()].flatMap(({ variant_id: variantId }) => variantId ?? []),
  );

  return {
    id,
    order_id,
    lines: Left.parse(parcel).items.map(({ line_item_id: lineId, quantity }) => {
      const item = bought.get(lineId);

      return { integration_key: keyOf(item?.variant_id, item?.product_title ?? lineId), quantity };
    }),
  };
}

async function refundRequest(
  container: MedusaContainer,
  { key: id, order_id }: Sync,
): Promise<RequestOf<"refund">> {
  const [refund] = await container
    .resolve(Modules.PAYMENT)
    .listRefunds({ id: [id] }, { relations: ["payment", "refund_reason"] });
  if (!refund) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `There is no refund ${id}.`);
  }

  return {
    id,
    order_id,
    reason: refund.refund_reason?.label || refund.note || null,
    total: writeCents(Math.round(Number(refund.amount) * 100)),
    payment: await describePayment(refund.payment, refund.created_at),
  };
}

const decode = Schema.decodeUnknownSync(OperationSchema);

/**
 * Writes the request for what a Sync Record is about.
 *
 * It fails with `OperationRefused` when Odoo could not do it, so that nobody has
 * to ask Odoo first.
 */
export async function writeRequest(
  container: MedusaContainer,
  sync: Sync,
): Promise<OperationEncoded["request"]> {
  switch (sync.kind) {
    case "order":
      return orderRequest(container, sync);
    case "parcel":
      return parcelRequest(container, sync);
    case "cancellation":
      return { id: sync.key, order_id: sync.order_id };
    case "refund":
      return refundRequest(container, sync);
  }
}

/** Reads a request that a Sync Record keeps. */
export const readOperation = ({ kind, request }: Pick<Sync, "kind" | "request">): Operation =>
  decode({ kind, request });

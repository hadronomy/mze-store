import { Schema } from "effect";

import { DecimalSchema, OdooIntegrationKeySchema } from "./contract";

export const ODOO_ORDER_CONTRACT_VERSION = "mze.odoo.order.v1" as const;
export const ODOO_INVOICES_METHOD = "read_invoices" as const;

/** Money with the tax inside, in euros and always with both cents. */
export const AmountSchema = Schema.String.check(Schema.isPattern(/^\d+\.\d{2}$/u)).pipe(
  Schema.brand("@mze-store/odoo-bridge/Amount"),
);
export type Amount = Schema.Schema.Type<typeof AmountSchema>;

/** A day in the shop, such as `2027-01-31`. */
export const DaySchema = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/u));

const PositiveInt = Schema.Int.check(Schema.isGreaterThan(0));
const OptionalText = Schema.NullOr(Schema.NonEmptyString);

/**
 * Who buys, or who gets the Parcel.
 *
 * Only what an Invoice prints. Odoo never needs an email or a phone, so an Erasure has nothing to
 * forget there.
 */
export const ContactSchema = Schema.Struct({
  city: Schema.NonEmptyString,
  /** ISO 3166-1, such as `ES`. */
  country: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  /** The part of ISO 3166-2 after the country, such as `TF`. */
  province: OptionalText,
  street: Schema.NonEmptyString,
  street2: OptionalText,
  taxId: OptionalText,
  zip: Schema.NonEmptyString,
}).pipe(Schema.encodeKeys({ taxId: "tax_id" }));
export type Contact = Schema.Schema.Type<typeof ContactSchema>;

/** Where the money came from or went to. */
export const OrderPaymentSchema = Schema.Struct({
  /** What the Invoice calls it, such as `Tarjeta ···· 4242`. */
  label: Schema.NonEmptyString,
  on: DaySchema,
  /** The ID that the payment provider gave it. */
  reference: Schema.NonEmptyString,
});

export const OrderLineSchema = Schema.Struct({
  /** `null` for the shipping. */
  integrationKey: Schema.NullOr(OdooIntegrationKeySchema),
  name: Schema.NonEmptyString,
  quantity: PositiveInt,
  /** In percent. */
  taxRate: DecimalSchema,
  /** What the Shopper paid for the whole line. */
  total: AmountSchema,
}).pipe(Schema.encodeKeys({ integrationKey: "integration_key", taxRate: "tax_rate" }));
export type OrderLine = Schema.Schema.Type<typeof OrderLineSchema>;

/** A paid Order, as it was at that moment. */
export const WebOrderSchema = Schema.Struct({
  currency: Schema.NonEmptyString,
  customer: ContactSchema,
  /** `null` when the Shopper picks it up in the shop. */
  deliverTo: Schema.NullOr(ContactSchema),
  id: Schema.NonEmptyString,
  lines: Schema.NonEmptyArray(OrderLineSchema),
  /** The number that the Shopper knows. */
  number: Schema.NonEmptyString,
  payment: OrderPaymentSchema,
  total: AmountSchema,
}).pipe(Schema.encodeKeys({ deliverTo: "deliver_to" }));
export type WebOrder = Schema.Schema.Type<typeof WebOrderSchema>;

const ParcelSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  lines: Schema.Array(
    Schema.Struct({
      integrationKey: OdooIntegrationKeySchema,
      quantity: PositiveInt,
    }).pipe(Schema.encodeKeys({ integrationKey: "integration_key" })),
  ),
  orderId: Schema.NonEmptyString,
}).pipe(Schema.encodeKeys({ orderId: "order_id" }));

const CancellationSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  orderId: Schema.NonEmptyString,
}).pipe(Schema.encodeKeys({ orderId: "order_id" }));

const RefundSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  orderId: Schema.NonEmptyString,
  payment: OrderPaymentSchema,
  reason: OptionalText,
  total: AmountSchema,
}).pipe(Schema.encodeKeys({ orderId: "order_id" }));

/**
 * Something that happened in the web shop and that Odoo must do its part of.
 *
 * `request.id` is the name of the thing that happened. Odoo does each one once,
 * however often it hears of it.
 */
export const OperationSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("order"), request: WebOrderSchema }),
  Schema.Struct({ kind: Schema.Literal("parcel"), request: ParcelSchema }),
  Schema.Struct({ kind: Schema.Literal("cancellation"), request: CancellationSchema }),
  Schema.Struct({ kind: Schema.Literal("refund"), request: RefundSchema }),
]);
export type Operation = Schema.Schema.Type<typeof OperationSchema>;
export type OperationEncoded = Schema.Codec.Encoded<typeof OperationSchema>;
export type OperationKind = Operation["kind"];

/** How Odoo calls each operation, and the argument that takes the request. */
export const ODOO_OPERATIONS = {
  order: { argument: "order", method: "accept_order" },
  parcel: { argument: "parcel", method: "send_parcel" },
  cancellation: { argument: "cancellation", method: "cancel_order" },
  refund: { argument: "refund", method: "refund_order" },
} as const satisfies Record<OperationKind, { readonly argument: string; readonly method: string }>;

/** The records that Odoo keeps for an operation. */
export const AcceptedSchema = Schema.Struct({
  contractVersion: Schema.Literal(ODOO_ORDER_CONTRACT_VERSION),
  /** The Invoice of an Order, or the credit note of a refund. */
  invoice: Schema.NullOr(Schema.Struct({ id: PositiveInt, number: Schema.NonEmptyString })),
  sale: Schema.Struct({ id: PositiveInt, name: Schema.NonEmptyString }),
  status: Schema.Literal("accepted"),
}).pipe(Schema.encodeKeys({ contractVersion: "contract_version" }));
export type Accepted = Schema.Schema.Type<typeof AcceptedSchema>;

const RefusedSchema = Schema.Struct({
  code: Schema.Literals([
    "conflict",
    "invalid",
    "tax_differs",
    "total_differs",
    "unknown_order",
    "unknown_product",
    "verifactu",
  ]),
  contractVersion: Schema.Literal(ODOO_ORDER_CONTRACT_VERSION),
  message: Schema.NonEmptyString,
  status: Schema.Literal("refused"),
}).pipe(Schema.encodeKeys({ contractVersion: "contract_version" }));

export const AnswerSchema = Schema.Union([AcceptedSchema, RefusedSchema]);
export type AnswerEncoded = Schema.Codec.Encoded<typeof AnswerSchema>;
export type RefusalCode = Schema.Schema.Type<typeof RefusedSchema>["code"];

const PartySchema = Schema.Struct({
  city: OptionalText,
  country: OptionalText,
  name: Schema.NonEmptyString,
  province: OptionalText,
  street: OptionalText,
  street2: OptionalText,
  taxId: OptionalText,
  zip: OptionalText,
}).pipe(Schema.encodeKeys({ taxId: "tax_id" }));
export type InvoiceParty = Schema.Schema.Type<typeof PartySchema>;

/** All that the Invoice document shows. The amounts of a credit note are positive here. */
export const InvoiceSchema = Schema.Struct({
  /** Without tax. */
  base: DecimalSchema,
  /** The number of the Invoice that a credit note corrects. */
  corrects: OptionalText,
  customer: PartySchema,
  id: PositiveInt,
  issuedOn: DaySchema,
  issuer: PartySchema,
  kind: Schema.Literals(["credit_note", "invoice"]),
  lines: Schema.NonEmptyArray(
    Schema.Struct({
      base: DecimalSchema,
      name: Schema.NonEmptyString,
      quantity: PositiveInt,
      taxRate: DecimalSchema,
      total: DecimalSchema,
      /** Without tax. */
      unitPrice: DecimalSchema,
      /** With tax. */
      unitTotal: DecimalSchema,
    }).pipe(
      Schema.encodeKeys({
        taxRate: "tax_rate",
        unitPrice: "unit_price",
        unitTotal: "unit_total",
      }),
    ),
  ),
  number: Schema.NonEmptyString,
  orderNumber: Schema.NonEmptyString,
  payments: Schema.Array(
    Schema.Struct({ amount: DecimalSchema, label: Schema.NonEmptyString, on: DaySchema }),
  ),
  /** What is not paid yet. */
  pending: DecimalSchema,
  /** A *factura simplificada*: it does not name who bought. */
  simplified: Schema.Boolean,
  taxes: Schema.Array(
    Schema.Struct({
      amount: DecimalSchema,
      base: DecimalSchema,
      /** `IGIC` or `IVA`. */
      name: Schema.NonEmptyString,
      rate: DecimalSchema,
    }),
  ),
  total: DecimalSchema,
  /** What the code of the tax agency holds. `null` while Odoo does not use Veri*Factu. */
  verifactuUrl: Schema.NullOr(Schema.NonEmptyString),
}).pipe(
  Schema.encodeKeys({
    issuedOn: "issued_on",
    orderNumber: "order_number",
    verifactuUrl: "verifactu_url",
  }),
);
export type Invoice = Schema.Schema.Type<typeof InvoiceSchema>;
export type InvoiceEncoded = Schema.Codec.Encoded<typeof InvoiceSchema>;

export const InvoicesSchema = Schema.Struct({
  contractVersion: Schema.Literal(ODOO_ORDER_CONTRACT_VERSION),
  /** The Invoice first, then its credit notes. `null` when Odoo does not know the Order. */
  invoices: Schema.NullOr(Schema.Array(InvoiceSchema)),
}).pipe(Schema.encodeKeys({ contractVersion: "contract_version" }));
export type InvoicesEncoded = Schema.Codec.Encoded<typeof InvoicesSchema>;

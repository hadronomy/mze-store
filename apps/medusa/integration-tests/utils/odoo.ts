import {
  CatalogBatchRequestSchema,
  ODOO_OPERATIONS,
  OperationSchema,
} from "@mze-store/odoo-bridge";
import type {
  AnswerEncoded,
  CatalogBatchEncoded,
  ImageEncoded,
  InvoiceEncoded,
  InvoicesEncoded,
  OperationEncoded,
  OperationKind,
  StockReadingEncoded,
} from "@mze-store/odoo-bridge";
import { provinces } from "@mze-store/territory/spain";
import { Schema } from "effect";
import { setTimeout as sleep } from "node:timers/promises";

const BRIDGE_PATH = "/json/2/mze.medusa.bridge/";
const WRITTEN_AT = "2026-08-08T11:40:28Z";

export type OdooItem = CatalogBatchEncoded["items"][number];
type OdooTemplate = OdooItem["template"];
type OdooVariant = OdooItem["variants"][number];

/** The tax that the shop's own Province puts inside an Odoo price. */
export const IGIC_INCLUDED: OdooTemplate["taxes"][number] = {
  amount: "7.0000",
  amount_type: "percent",
  id: 1,
  include_base_amount: false,
  is_base_affected: true,
  name: "IGIC 7%",
  parent_tax_id: null,
  price_included: true,
  sequence: 1,
};

/** The taxes of a Product in the Canary Islands and in the rest of Spain. */
export const odooTaxes = (igic: number, iva: number): OdooTemplate["position_taxes"] => [
  { position_id: 1, tax: { name: "IGIC", percent: igic.toFixed(4) } },
  { position_id: 2, tax: { name: "IVA", percent: iva.toFixed(4) } },
];

const isCanary = (code: string) => code === "es-gc" || code === "es-tf";
/** The Canary chart of Odoo, with the fiscal position that an accountant adds for the Peninsula. */
export const FISCAL_POSITIONS: CatalogBatchEncoded["fiscal_positions"] = [
  { id: 1, name: "Canary Islands", provinces: ["es-gc", "es-tf"] },
  {
    id: 2,
    name: "Península y Baleares",
    provinces: provinces.flatMap(({ code }) => (isCanary(code) ? [] : code)),
  },
];

/** An Odoo Variant. `values` lists the attribute value IDs that it takes. */
export function odooVariant(
  id: number,
  { values = {}, ...changes }: Partial<OdooVariant> & { values?: Record<number, number> } = {},
): OdooVariant {
  return {
    active: true,
    attribute_values: Object.entries(values).map(([attributeId, valueId]) => ({
      attribute_id: Number(attributeId),
      value_id: valueId,
    })),
    barcode: null,
    default_code: `SKU-${id}`,
    id,
    integration_key: keyOf("9000", id),
    image: null,
    model: "product.product",
    name: `Variant ${id}`,
    price: "10.00",
    price_rule_id: null,
    sale_ok: true,
    write_date: WRITTEN_AT,
    ...changes,
  };
}

export function odooAttribute(
  id: number,
  name: string,
  values: Record<number, string>,
  mode: OdooTemplate["attributes"][number]["variant_creation_mode"] = "always",
): OdooTemplate["attributes"][number] {
  const [first, ...rest] = Object.entries(values).map(([valueId, valueName]) => ({
    id: Number(valueId),
    color: null,
    name: valueName,
    template_value_id: Number(valueId) + 1000,
  }));
  if (!first) {
    throw new Error(`The attribute ${name} needs a value.`);
  }

  return { id, name, values: [first, ...rest], variant_creation_mode: mode };
}

export function odooItem(
  id: number,
  template: Partial<OdooTemplate> = {},
  variants: OdooItem["variants"] = [odooVariant(id * 10)],
): OdooItem {
  return {
    source_revision: { id, write_date: WRITTEN_AT },
    template: {
      active: true,
      attributes: [],
      description: null,
      id,
      integration_key: keyOf("8000", id),
      image: null,
      model: "product.template",
      name: `Product ${id}`,
      position_taxes: odooTaxes(7, 21),
      sale_ok: true,
      supplier_brand: null,
      taxes: [],
      write_date: WRITTEN_AT,
      ...template,
    },
    variants,
  };
}

const decodeRequest = Schema.decodeUnknownSync(CatalogBatchRequestSchema);

type Refusal = Extract<AnswerEncoded, { readonly status: "refused" }>["code"];

const decodeOperation = Schema.decodeUnknownSync(OperationSchema);
const encodeOperation = Schema.encodeSync(OperationSchema);
const decodeBody = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json));
const decodeOrders = Schema.decodeUnknownSync(
  Schema.Struct({ orders: Schema.Array(Schema.String) }),
);

const isKind = (name: string): name is OperationKind => name in ODOO_OPERATIONS;
const kindOf = (pathname: string): OperationKind | undefined =>
  Object.keys(ODOO_OPERATIONS)
    .filter(isKind)
    .find((kind) => pathname.endsWith(`/${ODOO_OPERATIONS[kind].method}`));

const decodeImageRequest = Schema.decodeUnknownSync(
  Schema.Struct({ integration_key: Schema.String }),
);
/** One green dot. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaGj4DwAEBgIBj8qX2QAAAABJRU5ErkJggg==";

const decodeInvoiceRequest = Schema.decodeUnknownSync(Schema.Struct({ order_id: Schema.String }));

const SHOP = {
  name: "Mizona Ecológica",
  tax_id: "12345678Z",
  street: "Calle del Comercio 1",
  street2: null,
  zip: "38001",
  city: "Santa Cruz de Tenerife",
  province: "Santa Cruz de Tenerife",
  country: "España",
};

/** Enough of an Invoice to read and to draw. The real amounts are the work of Odoo. */
const invoiceOf = (
  id: number,
  number: string,
  order: Extract<OperationEncoded, { readonly kind: "order" }>["request"],
  correction?: {
    readonly corrects: string;
    readonly refund: Extract<OperationEncoded, { readonly kind: "refund" }>["request"];
  },
): InvoiceEncoded => {
  const { total, payment } = correction?.refund ?? order;
  const base = (Number(total) / 1.07).toFixed(2);
  const amount = (Number(total) - Number(base)).toFixed(2);

  return {
    id,
    number,
    kind: correction ? "credit_note" : "invoice",
    simplified: order.customer.tax_id === null,
    corrects: correction?.corrects ?? null,
    order_number: order.number,
    issued_on: payment.on,
    issuer: SHOP,
    customer: {
      name: order.customer.name,
      tax_id: order.customer.tax_id,
      street: order.customer.street,
      street2: order.customer.street2,
      zip: order.customer.zip,
      city: order.customer.city,
      province: order.customer.province,
      country: order.customer.country,
    },
    lines: [
      {
        name: "Jabón de aloe vera · 100 g",
        quantity: 1,
        tax_rate: "7.0000",
        unit_price: base,
        unit_total: total,
        base,
        total,
      },
    ],
    base,
    taxes: [{ name: "IGIC", rate: "7.0000", base, amount }],
    total,
    payments: [{ label: payment.label, on: payment.on, amount: total }],
    pending: "0.00",
    verifactu_url: "https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=12345678Z",
  };
};

/**
 * The part of Odoo that takes the web Orders. It does each operation once, and
 * refuses the same one with other data.
 */
function startSales() {
  const done = new Map<string, { readonly sent: string; readonly answer: AnswerEncoded }>();
  const numberOf = (kind: OperationKind, id: string) => {
    const answer = done.get(`${kind} ${id}`)?.answer;

    return (answer?.status === "accepted" && answer.invoice) || { id: 0, number: "" };
  };
  const sales = {
    /** What Odoo did, oldest first. */
    operations: [] as Array<OperationEncoded>,
    /** How often somebody called, with the calls that Odoo did already. */
    calls: 0,
    /** Odoo does the work, and the answer does not arrive. */
    losesAnswers: false,
    isDown: false,
    /** Why Odoo refuses each new operation. */
    refusal: null as { readonly code: Refusal; readonly message: string } | null,

    answer: (operation: OperationEncoded): AnswerEncoded => {
      const contract_version = "mze.odoo.order.v1";
      const key = `${operation.kind} ${operation.request.id}`;
      const sent = JSON.stringify(operation.request);
      const before = done.get(key);
      if (before) {
        return before.sent === sent
          ? before.answer
          : { contract_version, status: "refused", code: "conflict", message: "Other data." };
      }
      if (sales.refusal) {
        return { contract_version, status: "refused", ...sales.refusal };
      }
      sales.operations.push(operation);
      const id = sales.operations.length;
      const number = String(id).padStart(5, "0");
      const answer = {
        contract_version,
        status: "accepted",
        sale: { id, name: `S${number}` },
        invoice:
          operation.kind === "order"
            ? { id, number: `WEB/2027/${number}` }
            : operation.kind === "refund"
              ? { id, number: `RWEB/2027/${number}` }
              : null,
      } satisfies AnswerEncoded;
      done.set(key, { sent, answer });

      return answer;
    },

    /** The Invoice of an Order and its credit notes, or `null` for an unknown Order. */
    invoicesOf: (orderId: string): InvoicesEncoded["invoices"] => {
      const order = sales.operations.flatMap(({ kind, request }) =>
        kind === "order" && request.id === orderId ? request : [],
      )[0];
      if (!order) {
        return null;
      }
      const sale = numberOf("order", orderId);
      const refunds = sales.operations.flatMap(({ kind, request }) =>
        kind === "refund" && request.order_id === orderId ? request : [],
      );

      return [
        invoiceOf(sale.id, sale.number, order),
        ...refunds.map((refund) => {
          const { id, number } = numberOf("refund", refund.id);

          return invoiceOf(id, number, order, { corrects: sale.number, refund });
        }),
      ];
    },

    /** The pieces that the sales took out of the free stock. */
    takenOf: (integrationKey: string): number => {
      const cancelled = new Set(
        sales.operations.flatMap(({ kind, request }) =>
          kind === "cancellation" ? request.order_id : [],
        ),
      );

      return sales.operations
        .flatMap(({ kind, request }) =>
          kind === "order" && !cancelled.has(request.id) ? request.lines : [],
        )
        .filter((line) => line.integration_key === integrationKey)
        .reduce((sum, { quantity }) => sum + quantity, 0);
    },

    /** The Orders among these that Odoo has. */
    among: (orderIds: ReadonlyArray<string>) => orderIds.filter((id) => done.has(`order ${id}`)),
  };

  return sales;
}

/**
 * An Odoo that answers from a list in memory.
 *
 * It stands behind `globalThis.fetch`, so the bridge client, its decoding, and
 * its paging all run as they do against the real one.
 */
export function startOdoo() {
  const realFetch = globalThis.fetch;
  const odoo = {
    items: [] as ReadonlyArray<OdooItem>,
    fiscalPositions: FISCAL_POSITIONS,
    deliveryTaxes: odooTaxes(7, 21),
    supplierBrands: [] as CatalogBatchEncoded["supplier_brands"],
    sales: startSales(),
    /**
     * The free quantity by Variant ID, before the web Orders. `null` stands for
     * a Product that nobody counts.
     */
    free: {} as Record<number, string | null>,
    /** What every image is. */
    imageType: "image/png",
    /** How often somebody read the stock. */
    stockReadings: 0,
    /** Odoo looks at its stock, and then needs this long to send the answer. */
    slowMs: 0,
    /** A bad gateway. An import asks again for a minute, and a preview does not. */
    isDown: false,
    /** The API key is wrong, so to ask again is no help. */
    refusesKey: false,
    stop: () => {
      globalThis.fetch = realFetch;
    },
  };

  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith(BRIDGE_PATH)) {
      return realFetch(request);
    }
    if (odoo.isDown) {
      return new Response("Bad gateway", { status: 502 });
    }
    if (odoo.refusesKey) {
      return new Response("Unauthorized", { status: 401 });
    }

    if (pathname.endsWith("/read_stock")) {
      odoo.stockReadings += 1;
      const { orders } = decodeOrders(await request.json());
      const reading = {
        contract_version: "mze.odoo.stock.v1",
        counted_orders: odoo.sales.among(orders),
        read_at: WRITTEN_AT,
        variants: odoo.items
          .flatMap(({ variants }) => variants)
          .filter(({ active, sale_ok }) => active && sale_ok)
          .map(({ id, integration_key }) => ({
            integration_key,
            free: freeOf(odoo.free[id], odoo.sales.takenOf(integration_key)),
          })),
      } satisfies StockReadingEncoded;
      await sleep(odoo.slowMs);

      return Response.json(reading);
    }

    if (pathname.endsWith("/read_image")) {
      const { integration_key: key } = decodeImageRequest(await request.json());
      const owner = odoo.items
        .flatMap(({ template, variants }) => [template, ...variants])
        .find(({ integration_key }) => integration_key === key);

      return Response.json({
        checksum: owner?.image ?? "",
        content: PNG,
        contract_version: "mze.odoo.image.v1",
        mime_type: odoo.imageType,
      } satisfies ImageEncoded);
    }

    if (pathname.endsWith("/read_invoices")) {
      const { order_id: orderId } = decodeInvoiceRequest(await request.json());

      return odoo.sales.isDown
        ? new Response("Bad gateway", { status: 502 })
        : Response.json({
            contract_version: "mze.odoo.order.v1",
            invoices: odoo.sales.invoicesOf(orderId),
          } satisfies InvoicesEncoded);
    }

    const kind = kindOf(pathname);
    if (kind !== undefined) {
      odoo.sales.calls += 1;
      if (odoo.sales.isDown) {
        return new Response("Bad gateway", { status: 502 });
      }
      const body = decodeBody(await request.json());
      // The real one reads a request strictly too.
      const operation = encodeOperation(
        decodeOperation({ kind, request: body[ODOO_OPERATIONS[kind].argument] }),
      );
      const answer = odoo.sales.answer(operation);

      return odoo.sales.losesAnswers
        ? new Response("Gateway timeout", { status: 504 })
        : Response.json(answer);
    }

    const { cursor, limit } = decodeRequest(await request.json());
    const start = cursor
      ? odoo.items.findIndex(({ template }) => template.id === cursor.productId) + 1
      : 0;
    const items = odoo.items.slice(start, start + limit);
    const isLast = start + limit >= odoo.items.length;

    return Response.json({
      contract_version: "mze.odoo.catalog.v3",
      delivery_taxes: odoo.deliveryTaxes,
      fiscal_positions: odoo.fiscalPositions,
      items,
      next_cursor: isLast ? null : (items.at(-1)?.source_revision ?? null),
      price_list: { currency: "EUR", id: 1, name: "Public Pricelist" },
      priced_at: WRITTEN_AT,
      supplier_brands: odoo.supplierBrands,
    } satisfies CatalogBatchEncoded);
  };

  return odoo;
}

const freeOf = (there: string | null | undefined, taken: number): string | null =>
  there === null ? null : (Number(there ?? 0) - taken).toFixed(4);

const keyOf = (group: string, id: number): string =>
  `00000000-0000-4000-${group}-${String(id).padStart(12, "0")}`;

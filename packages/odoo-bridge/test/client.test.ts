import { Effect, Fiber, Layer, Redacted, Result, Schema } from "effect";
import * as TestClock from "effect/testing/TestClock";
import { FetchHttpClient } from "effect/http";
import { describe, expect, it } from "@effect/vitest";

import {
  CatalogBatchSchema,
  ODOO_BRIDGE_MODEL,
  ODOO_BRIDGE_MODULE,
  ODOO_CATALOG_METHOD,
  ODOO_IMAGE_METHOD,
  ODOO_STOCK_METHOD,
  OdooIntegrationKeySchema,
  decodeCatalogBatch,
} from "~/contract";
import type {
  CatalogBatchEncoded,
  CatalogBatchInput,
  ImageEncoded,
  OdooIntegrationKey,
  StockReadingEncoded,
} from "~/contract";
import * as OdooBridge from "~/odoo-bridge";
import { ODOO_INVOICES_METHOD, OperationSchema } from "~/order-contract";
import type {
  AnswerEncoded,
  InvoiceEncoded,
  InvoicesEncoded,
  Operation,
  OperationEncoded,
} from "~/order-contract";

const API_KEY = "odoo-test-api-key";
const options = {
  apiKey: Redacted.make(API_KEY),
  baseUrl: "https://odoo.eden.mizonaecologica.es",
  database: "odoo",
} as const satisfies OdooBridge.Options;

const catalogWire = {
  contract_version: "mze.odoo.catalog.v3",
  delivery_taxes: [{ position_id: 1, tax: { name: "IGIC", percent: "7.0000" } }],
  fiscal_positions: [{ id: 1, name: "Canary Islands", provinces: ["es-gc", "es-tf"] }],
  items: [
    {
      source_revision: { id: 352, write_date: "2026-08-09T12:00:00Z" },
      template: {
        active: true,
        attributes: [
          {
            id: 11,
            name: "Colour",
            values: [
              { id: 21, name: "Amber", color: "#b5651d", template_value_id: 31 },
              { id: 22, name: "Clear", color: null, template_value_id: 32 },
            ],
            variant_creation_mode: "always",
          },
          {
            id: 12,
            name: "Gift message",
            values: [{ id: 23, name: "Included", color: null, template_value_id: 33 }],
            variant_creation_mode: "never",
          },
        ],
        description: null,
        id: 352,
        integration_key: "3f8c5e48-4aa9-4a77-b4f4-1f9ff22e1182",
        image: "0f1a",
        model: "product.template",
        name: "A-TOPIC GEL",
        position_taxes: [
          { position_id: 1, tax: { name: "IGIC", percent: "9.5000" } },
          { position_id: 2, tax: null },
        ],
        sale_ok: true,
        supplier_brand: "7d1c9c6e-1b1f-4d52-8f0e-3f1f0a6f8a01",
        taxes: [
          {
            amount: "7.0000",
            amount_type: "percent",
            id: 1,
            include_base_amount: false,
            is_base_affected: true,
            name: "IGIC 7%",
            parent_tax_id: null,
            price_included: true,
            sequence: 1,
          },
        ],
        write_date: "2026-08-08T11:40:28Z",
      },
      variants: [
        {
          active: true,
          attribute_values: [{ attribute_id: 11, value_id: 21 }],
          barcode: "8412345678901",
          default_code: "ATOPIC-001",
          id: 823,
          integration_key: "5aa969c0-8eb2-4a68-a093-8e0f9bd66f52",
          image: null,
          model: "product.product",
          name: "A-TOPIC GEL (Amber)",
          price: "20.75",
          price_rule_id: null,
          sale_ok: true,
          write_date: "2026-08-08T11:40:28Z",
        },
        {
          active: false,
          attribute_values: [{ attribute_id: 11, value_id: 22 }],
          barcode: null,
          default_code: "ATOPIC-002",
          id: 824,
          integration_key: "a3470647-b7cd-47e4-b038-77f8a4bfe24c",
          image: "2b3c",
          model: "product.product",
          name: "A-TOPIC GEL (Clear)",
          price: "22.50",
          price_rule_id: 47,
          sale_ok: false,
          write_date: "2026-08-09T12:00:00Z",
        },
      ],
    },
  ],
  next_cursor: null,
  price_list: { currency: "EUR", id: 1, name: "Public Pricelist" },
  priced_at: "2026-08-10T09:30:00Z",
  supplier_brands: [
    { integration_key: "7d1c9c6e-1b1f-4d52-8f0e-3f1f0a6f8a01", name: "Aloe del Sur" },
  ],
} as const satisfies CatalogBatchEncoded;

const catalog = {
  contractVersion: "mze.odoo.catalog.v3",
  deliveryTaxes: [{ positionId: 1, tax: { name: "IGIC", percent: "7.0000" } }],
  fiscalPositions: [{ id: 1, name: "Canary Islands", provinces: ["es-gc", "es-tf"] }],
  items: [
    {
      sourceRevision: { changedAt: "2026-08-09T12:00:00Z", productId: 352 },
      template: {
        active: true,
        attributes: [
          {
            id: 11,
            name: "Colour",
            values: [
              { id: 21, name: "Amber", color: "#b5651d", templateValueId: 31 },
              { id: 22, name: "Clear", color: null, templateValueId: 32 },
            ],
            variantCreationMode: "always",
          },
          {
            id: 12,
            name: "Gift message",
            values: [{ id: 23, name: "Included", color: null, templateValueId: 33 }],
            variantCreationMode: "never",
          },
        ],
        description: null,
        id: 352,
        integrationKey: "3f8c5e48-4aa9-4a77-b4f4-1f9ff22e1182",
        image: "0f1a",
        model: "product.template",
        name: "A-TOPIC GEL",
        positionTaxes: [
          { positionId: 1, tax: { name: "IGIC", percent: "9.5000" } },
          { positionId: 2, tax: null },
        ],
        saleOk: true,
        supplierBrand: "7d1c9c6e-1b1f-4d52-8f0e-3f1f0a6f8a01",
        taxes: [
          {
            amount: "7.0000",
            amountType: "percent",
            id: 1,
            includeBaseAmount: false,
            isBaseAffected: true,
            name: "IGIC 7%",
            parentTaxId: null,
            priceIncluded: true,
            sequence: 1,
          },
        ],
        writeDate: "2026-08-08T11:40:28Z",
      },
      variants: [
        {
          active: true,
          attributeValues: [{ attributeId: 11, valueId: 21 }],
          barcode: "8412345678901",
          id: 823,
          integrationKey: "5aa969c0-8eb2-4a68-a093-8e0f9bd66f52",
          internalReference: "ATOPIC-001",
          image: null,
          model: "product.product",
          name: "A-TOPIC GEL (Amber)",
          price: "20.75",
          priceRuleId: null,
          saleOk: true,
          writeDate: "2026-08-08T11:40:28Z",
        },
        {
          active: false,
          attributeValues: [{ attributeId: 11, valueId: 22 }],
          barcode: null,
          id: 824,
          integrationKey: "a3470647-b7cd-47e4-b038-77f8a4bfe24c",
          internalReference: "ATOPIC-002",
          image: "2b3c",
          model: "product.product",
          name: "A-TOPIC GEL (Clear)",
          price: "22.50",
          priceRuleId: 47,
          saleOk: false,
          writeDate: "2026-08-09T12:00:00Z",
        },
      ],
    },
  ],
  nextCursor: null,
  priceList: { currency: "EUR", id: 1, name: "Public Pricelist" },
  pricedAt: "2026-08-10T09:30:00Z",
  supplierBrands: [
    { integrationKey: "7d1c9c6e-1b1f-4d52-8f0e-3f1f0a6f8a01", name: "Aloe del Sur" },
  ],
} as const;

const stockWire = {
  contract_version: "mze.odoo.stock.v1",
  read_at: "2026-08-10T09:30:00Z",
  counted_orders: ["order_1"],
  variants: [
    { free: "4.0000", integration_key: "5aa969c0-8eb2-4a68-a093-8e0f9bd66f52" },
    { free: "-1.0000", integration_key: "a3470647-b7cd-47e4-b038-77f8a4bfe24c" },
    { free: null, integration_key: "3f8c5e48-4aa9-4a77-b4f4-1f9ff22e1182" },
  ],
} as const satisfies StockReadingEncoded;

const stock = {
  contractVersion: "mze.odoo.stock.v1",
  readAt: "2026-08-10T09:30:00Z",
  countedOrders: ["order_1"],
  variants: [
    { free: "4.0000", integrationKey: "5aa969c0-8eb2-4a68-a093-8e0f9bd66f52" },
    { free: "-1.0000", integrationKey: "a3470647-b7cd-47e4-b038-77f8a4bfe24c" },
    { free: null, integrationKey: "3f8c5e48-4aa9-4a77-b4f4-1f9ff22e1182" },
  ],
} as const;

const shopper = {
  city: "Santa Cruz de Tenerife",
  country: "ES",
  email: "carmen@example.com",
  name: "Carmen Pérez",
  phone: null,
  province: "TF",
  street: "Calle Ejemplo 12",
  street2: null,
  tax_id: null,
  zip: "38001",
};
const card = { label: "Tarjeta ···· 4242", on: "2027-01-01", reference: "pi_1" };

const operations = {
  order: {
    currency: "EUR",
    customer: shopper,
    deliver_to: null,
    id: "order_1",
    lines: [
      {
        integration_key: "5aa969c0-8eb2-4a68-a093-8e0f9bd66f52",
        name: "Jabón de aloe vera",
        quantity: 3,
        tax_rate: "7",
        total: "14.00",
      },
      { integration_key: null, name: "Envío", quantity: 1, tax_rate: "7", total: "4.95" },
    ],
    number: "482913",
    payment: card,
    total: "18.95",
  },
  parcel: {
    id: "ful_1",
    lines: [{ integration_key: "5aa969c0-8eb2-4a68-a093-8e0f9bd66f52", quantity: 3 }],
    order_id: "order_1",
  },
  cancellation: { id: "order_1", order_id: "order_1" },
  refund: { id: "ref_1", order_id: "order_1", payment: card, reason: null, total: "5.00" },
} as const satisfies { [Kind in OperationEncoded["kind"]]: RequestOf<Kind> };

type RequestOf<Kind extends OperationEncoded["kind"]> = Extract<
  OperationEncoded,
  { readonly kind: Kind }
>["request"];

const operation = (kind: OperationEncoded["kind"]): Operation =>
  Schema.decodeUnknownSync(OperationSchema)({ kind, request: operations[kind] });

const accepted = {
  contract_version: "mze.odoo.order.v1",
  invoice: { id: 361, number: "WEB/2027/00001" },
  sale: { id: 173, name: "S00173" },
  status: "accepted",
} as const satisfies AnswerEncoded;

const invoiceWire = {
  base: "17.71",
  corrects: null,
  customer: { ...shopper, country: "España", province: "Santa Cruz de Tenerife" },
  id: 361,
  issued_on: "2027-01-01",
  issuer: {
    city: "Santa Cruz de Tenerife",
    country: "España",
    name: "MIZONA ECOLÓGICA",
    province: "Santa Cruz de Tenerife",
    street: "Calle Ejemplo 1",
    street2: null,
    tax_id: "A39200019",
    zip: "38001",
  },
  kind: "invoice",
  lines: [
    {
      base: "13.08",
      name: "Jabón de aloe vera",
      quantity: 3,
      tax_rate: "7.0000",
      total: "14.00",
      unit_price: "4.3600",
      unit_total: "4.6667",
    },
  ],
  number: "WEB/2027/00001",
  order_number: "482913",
  payments: [{ amount: "18.95", label: card.label, on: card.on }],
  pending: "0.00",
  simplified: true,
  taxes: [{ amount: "1.24", base: "17.71", name: "IGIC", rate: "7.0000" }],
  total: "18.95",
  verifactu_url: null,
} as const satisfies InvoiceEncoded;

const READS = [ODOO_CATALOG_METHOD, ODOO_IMAGE_METHOD, ODOO_STOCK_METHOD, ODOO_INVOICES_METHOD];
const WRITES = ["accept_order", "send_parcel", "cancel_order", "refund_order"];
const METHODS = [...READS, ...WRITES];

type JsonValue =
  | boolean
  | null
  | number
  | string
  | ReadonlyArray<JsonValue>
  | { readonly [key: string]: JsonValue };

function response<T>(body: T, status = 200): Response {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    status,
  });
}

function requestQueue(responses: ReadonlyArray<Response>) {
  const calls: Array<Request> = [];
  const remaining = [...responses];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    calls.push(new Request(input, init));
    const next = remaining.shift();
    if (next === undefined) {
      throw new Error("Unexpected Odoo request");
    }
    return next;
  };
  return { calls, fetch };
}

function documentationIndexResponse(): Response {
  return response({
    models: [{ methods: METHODS, model: ODOO_BRIDGE_MODEL }],
    modules: ["api_doc", ODOO_BRIDGE_MODULE],
  });
}

function contractResponses(fixture: JsonValue = catalogWire): Array<Response> {
  return [
    documentationIndexResponse(),
    response({
      methods: Object.fromEntries([
        ...READS.map((method) => [method, { api: ["model", "readonly"] }]),
        ...WRITES.map((method) => [method, { api: ["model"] }]),
      ]),
      model: ODOO_BRIDGE_MODEL,
    }),
    response(fixture),
    response(stockWire),
  ];
}

/** Runs the service behind `fetch`. An expected failure comes back as a `Result`. */
function odooBehind(fetch: typeof globalThis.fetch, overrides: Partial<OdooBridge.Options> = {}) {
  const layer = OdooBridge.layer({ ...options, ...overrides }).pipe(
    Layer.provide(FetchHttpClient.layer),
  );
  const run = <A, E>(program: Effect.Effect<A, E, OdooBridge.Service>) =>
    program.pipe(
      Effect.provide(layer),
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      Effect.result,
      Effect.runPromise,
    );

  return {
    checkContract: () => run(OdooBridge.checkContract),
    readCatalogBatch: (input?: CatalogBatchInput) => run(OdooBridge.readCatalogBatch(input)),
    readInvoices: (orderId: string) => run(OdooBridge.readInvoices(orderId)),
    readImage: (integrationKey: OdooIntegrationKey) => run(OdooBridge.readImage(integrationKey)),
    readStock: (orderIds?: ReadonlyArray<string>) => run(OdooBridge.readStock(orderIds)),
    send: (operation: Operation) => run(OdooBridge.send(operation)),
  };
}

function bridge(responses: ReadonlyArray<Response> = contractResponses()) {
  const queued = requestQueue(responses);
  return { odoo: odooBehind(queued.fetch), queued };
}

describe("Bridge Contract codecs", () => {
  it("restores branded Catalog identities at application boundaries", () => {
    expect(decodeCatalogBatch(catalogWire)).toEqual(catalog);
  });

  it("decodes Odoo keys and encodes the exact Bridge Contract", async () => {
    const decoded = await Schema.decodeUnknownPromise(CatalogBatchSchema)(catalogWire);
    expect(decoded).toEqual(catalog);
    await expect(Schema.encodePromise(CatalogBatchSchema)(decoded)).resolves.toEqual(catalogWire);
  });

  it.each([
    {
      name: "a variant-less Product",
      wire: {
        ...catalogWire,
        items: [
          {
            ...catalogWire.items[0],
            template: { ...catalogWire.items[0].template, attributes: [] },
            variants: [{ ...catalogWire.items[0].variants[0], attribute_values: [] }],
          },
        ],
      },
    },
    {
      name: "one always attribute with several Values",
      wire: {
        ...catalogWire,
        items: [
          {
            ...catalogWire.items[0],
            template: {
              ...catalogWire.items[0].template,
              attributes: [catalogWire.items[0].template.attributes[0]],
            },
          },
        ],
      },
    },
    {
      name: "several Variant-producing attributes",
      wire: {
        ...catalogWire,
        items: [
          {
            ...catalogWire.items[0],
            template: {
              ...catalogWire.items[0].template,
              attributes: [
                catalogWire.items[0].template.attributes[0],
                {
                  ...catalogWire.items[0].template.attributes[1],
                  name: "Packaging",
                  variant_creation_mode: "always",
                },
              ],
            },
            variants: catalogWire.items[0].variants.map((variant) => ({
              ...variant,
              attribute_values: [...variant.attribute_values, { attribute_id: 12, value_id: 23 }],
            })),
          },
        ],
      },
    },
    {
      name: "dynamic and never attributes with availability and identity fields",
      wire: {
        ...catalogWire,
        items: [
          {
            ...catalogWire.items[0],
            template: {
              ...catalogWire.items[0].template,
              attributes: [
                {
                  ...catalogWire.items[0].template.attributes[0],
                  variant_creation_mode: "dynamic",
                },
                catalogWire.items[0].template.attributes[1],
              ],
            },
            variants: [
              {
                ...catalogWire.items[0].variants[0],
                barcode: "8412345678999",
                default_code: "ATOPIC-RENAMED",
                name: "A-TOPIC GEL SOURCE LABEL",
              },
              { ...catalogWire.items[0].variants[1], active: true, sale_ok: true },
            ],
          },
        ],
      },
    },
  ])("round-trips $name", async ({ wire }) => {
    const decoded = await Schema.decodeUnknownPromise(CatalogBatchSchema)(wire);
    await expect(Schema.encodePromise(CatalogBatchSchema)(decoded)).resolves.toEqual(wire);
  });
});

describe("Odoo bridge client", () => {
  it("supports direct tagged-error recovery in the native API", async () => {
    const queued = requestQueue([]);
    const bridgeLayer = OdooBridge.layer({
      ...options,
    }).pipe(Layer.provide(FetchHttpClient.layer));
    const program = OdooBridge.readCatalogBatch({ limit: 101 }).pipe(
      Effect.catchTag("InvalidCatalogBatchInput", () => Effect.succeed(catalog)),
      Effect.provide(bridgeLayer),
      Effect.provideService(FetchHttpClient.Fetch, queued.fetch),
    );

    await expect(Effect.runPromise(program)).resolves.toEqual(catalog);
    expect(queued.calls).toHaveLength(0);
  });

  it.each([
    { expectedTag: "InvalidApiKey", overrides: { apiKey: Redacted.make("") } },
    { expectedTag: "InvalidDatabase", overrides: { database: "" } },
    { expectedTag: "InvalidRequestTimeout", overrides: { requestTimeout: 0 } },
  ])("validates options as $expectedTag", async ({ expectedTag, overrides }) => {
    const { fetch, calls } = requestQueue([]);
    expect(await odooBehind(fetch, overrides).readCatalogBatch()).toMatchObject({
      _tag: "Failure",
      failure: { _tag: expectedTag },
    });
    expect(calls).toHaveLength(0);
  });

  it("rejects a public hostname before it makes a request", async () => {
    const queued = requestQueue([]);
    const odoo = odooBehind(queued.fetch, { baseUrl: "https://clientes.mizonaecologica.es" });

    expect(await odoo.readCatalogBatch()).toMatchObject({
      _tag: "Failure",
      failure: { _tag: "PrivateOdooRouteRequired" },
    });
    expect(queued.calls).toHaveLength(0);
  });

  it("checks the documented methods and returns one answer of each", async () => {
    const { odoo, queued } = bridge();

    const checked = Result.getOrThrow(await odoo.checkContract());
    expect(checked).toEqual({ catalog, stock });
    expect(queued.calls.map((call) => call.url)).toEqual([
      "https://odoo.eden.mizonaecologica.es/doc-bearer/index.json",
      `https://odoo.eden.mizonaecologica.es/doc-bearer/${ODOO_BRIDGE_MODEL}.json`,
      `https://odoo.eden.mizonaecologica.es/json/2/${ODOO_BRIDGE_MODEL}/${ODOO_CATALOG_METHOD}`,
      `https://odoo.eden.mizonaecologica.es/json/2/${ODOO_BRIDGE_MODEL}/${ODOO_STOCK_METHOD}`,
    ]);
  });

  it("reads one Catalog Batch without a documentation request", async () => {
    const { odoo, queued } = bridge([response(catalogWire)]);

    expect(Result.getOrThrow(await odoo.readCatalogBatch({ limit: 1 }))).toEqual(catalog);
    expect(queued.calls).toHaveLength(1);
    expect(queued.calls[0]?.method).toBe("POST");
    expect(queued.calls[0]?.headers.get("authorization")).toBe("Bearer odoo-test-api-key");
    expect(queued.calls[0]?.headers.get("x-odoo-database")).toBe("odoo");
    await expect(queued.calls[0]?.json()).resolves.toEqual({ cursor: null, limit: 1 });
  });

  it("reads the image of one Variant", async () => {
    const VARIANT = OdooIntegrationKeySchema.make("a3470647-b7cd-47e4-b038-77f8a4bfe24c");
    const { odoo, queued } = bridge([
      response({
        checksum: "2b3c",
        content: Buffer.from("a picture").toString("base64"),
        contract_version: "mze.odoo.image.v1",
        mime_type: "image/webp",
      } satisfies ImageEncoded),
    ]);

    expect(Result.getOrThrow(await odoo.readImage(VARIANT))).toEqual({
      checksum: "2b3c",
      content: new Uint8Array(Buffer.from("a picture")),
      contractVersion: "mze.odoo.image.v1",
      mimeType: "image/webp",
    });
    await expect(queued.calls[0]?.json()).resolves.toEqual({
      integration_key: VARIANT,
    });
  });

  it("uses an Item Source Revision as the next read cursor", async () => {
    const { odoo, queued } = bridge([response(catalogWire), response(catalogWire)]);

    const first = Result.getOrThrow(await odoo.readCatalogBatch());
    const item = first.items[0];
    if (item === undefined) {
      throw new Error("Expected the Catalog Batch fixture to contain an Item");
    }
    Result.getOrThrow(await odoo.readCatalogBatch({ cursor: item.sourceRevision }));

    await expect(queued.calls[1]?.json()).resolves.toEqual({
      cursor: { id: 352, write_date: "2026-08-09T12:00:00Z" },
      limit: 100,
    });
  });

  it("rejects an invalid Catalog Batch input before it makes a request", async () => {
    const { odoo, queued } = bridge([]);

    await expect(odoo.readCatalogBatch({ limit: 101 })).resolves.toMatchObject({
      _tag: "Failure",
      failure: { _tag: "InvalidCatalogBatchInput" },
    });
    expect(queued.calls).toHaveLength(0);
  });

  it("requires the bridge module", async () => {
    const { odoo } = bridge([
      response({
        models: [{ methods: METHODS, model: ODOO_BRIDGE_MODEL }],
        modules: ["api_doc"],
      }),
    ]);

    await expect(odoo.checkContract()).resolves.toMatchObject({
      _tag: "Failure",
      failure: { _tag: "BridgeContractMissing", part: "module" },
    });
  });

  it.each([
    { api: ["readonly"], failure: { _tag: "BridgeContractNotModel" } },
    { api: ["model"], failure: { _tag: "BridgeContractNotReadonly" } },
  ])("rejects an invalid method marker: $failure._tag", async ({ api, failure }) => {
    const { odoo } = bridge([
      documentationIndexResponse(),
      response({
        methods: { [ODOO_CATALOG_METHOD]: { api } },
        model: ODOO_BRIDGE_MODEL,
      }),
    ]);

    await expect(odoo.checkContract()).resolves.toMatchObject({ _tag: "Failure", failure });
  });

  it("names the method that an older addon does not have", async () => {
    const { odoo } = bridge([
      documentationIndexResponse(),
      response({
        methods: { [ODOO_CATALOG_METHOD]: { api: ["model", "readonly"] } },
        model: ODOO_BRIDGE_MODEL,
      }),
    ]);

    const checked = await odoo.checkContract();
    expect(checked).toMatchObject({
      _tag: "Failure",
      failure: {
        _tag: "BridgeContractMissing",
        message: "The Odoo Bridge Contract method read_image is missing.",
      },
    });
  });

  it("reads the stock of every Variant in one request", async () => {
    const { odoo, queued } = bridge([response(stockWire)]);

    expect(Result.getOrThrow(await odoo.readStock(["order_1", "order_2"]))).toEqual(stock);
    expect(queued.calls.map(({ method, url }) => [method, new URL(url).pathname])).toEqual([
      ["POST", "/json/2/mze.medusa.bridge/read_stock"],
    ]);
    await expect(queued.calls[0]?.json()).resolves.toEqual({ orders: ["order_1", "order_2"] });
  });

  it.each([
    { name: "a quantity that is not a decimal", variants: [{ ...stockWire.variants[0], free: 4 }] },
    { name: "no quantity", variants: [{ integration_key: stockWire.variants[0].integration_key }] },
  ])("rejects stock with $name", async ({ variants }) => {
    const { odoo } = bridge([response({ ...stockWire, variants })]);

    await expect(odoo.readStock()).resolves.toMatchObject({
      _tag: "Failure",
      failure: { _tag: "InvalidStockResponse", isRetryable: false },
    });
  });

  it.each([
    { kind: "order", method: "accept_order", argument: "order" },
    { kind: "parcel", method: "send_parcel", argument: "parcel" },
    { kind: "cancellation", method: "cancel_order", argument: "cancellation" },
    { kind: "refund", method: "refund_order", argument: "refund" },
  ] as const)("sends the $kind with $method", async ({ kind, method, argument }) => {
    const { odoo, queued } = bridge([response(accepted)]);

    expect(Result.getOrThrow(await odoo.send(operation(kind)))).toMatchObject({
      invoice: { id: 361, number: "WEB/2027/00001" },
      sale: { id: 173, name: "S00173" },
    });
    expect(new URL(queued.calls[0]?.url ?? "").pathname).toBe(
      `/json/2/mze.medusa.bridge/${method}`,
    );
    await expect(queued.calls[0]?.json()).resolves.toEqual({ [argument]: operations[kind] });
  });

  it("gives a refusal as a failure that says what to correct", async () => {
    const { odoo } = bridge([
      response({
        code: "tax_differs",
        contract_version: "mze.odoo.order.v1",
        message: "The Shopper paid 21 % of tax.",
        status: "refused",
      } satisfies AnswerEncoded),
    ]);

    await expect(odoo.send(operation("order"))).resolves.toMatchObject({
      _tag: "Failure",
      failure: {
        _tag: "OperationRefused",
        code: "tax_differs",
        isRetryable: false,
        message: "The Shopper paid 21 % of tax.",
      },
    });
  });

  it("does not take an answer that it does not know for a success", async () => {
    const { odoo } = bridge([response({ ...accepted, status: "maybe" })]);

    await expect(odoo.send(operation("order"))).resolves.toMatchObject({
      _tag: "Failure",
      failure: { _tag: "InvalidOrderResponse" },
    });
  });

  it.each([
    { name: "an amount with one decimal", change: { total: "18.9" } },
    { name: "no line", change: { lines: [] } },
  ])("makes no Order with $name", ({ change }) => {
    expect(() =>
      Schema.decodeUnknownSync(OperationSchema)({
        kind: "order",
        request: { ...operations.order, ...change },
      }),
    ).toThrow();
  });

  it("reads the Invoices of an Order, and none of an Order that Odoo does not know", async () => {
    const { odoo, queued } = bridge([
      response({
        contract_version: "mze.odoo.order.v1",
        invoices: [invoiceWire],
      } satisfies InvoicesEncoded),
      response({
        contract_version: "mze.odoo.order.v1",
        invoices: null,
      } satisfies InvoicesEncoded),
    ]);

    expect(Result.getOrThrow(await odoo.readInvoices("order_1"))).toMatchObject([
      { issuedOn: "2027-01-01", issuer: { taxId: "A39200019" }, lines: [{ unitPrice: "4.3600" }] },
    ]);
    expect(Result.getOrThrow(await odoo.readInvoices("order_2"))).toEqual([]);
    await expect(queued.calls[0]?.json()).resolves.toEqual({ order_id: "order_1" });
  });

  it("rejects an empty catalog fixture", async () => {
    const { odoo } = bridge([
      ...contractResponses({
        ...catalogWire,
        items: [],
      }),
    ]);

    await expect(odoo.checkContract()).resolves.toMatchObject({
      _tag: "Failure",
      failure: { _tag: "CatalogFixtureEmpty" },
    });
  });

  it.each([
    { code: "AuthenticationFailed", status: 401 },
    { code: "PermissionDenied", status: 403 },
    { code: "UnexpectedStatus", status: 503 },
  ])("classifies HTTP $status as $code", async ({ code, status }) => {
    const { odoo, queued } = bridge([response({}, status), response(catalogWire)]);
    await expect(odoo.readCatalogBatch()).resolves.toMatchObject({
      _tag: "Failure",
      failure: { _tag: code },
    });
    expect(queued.calls).toHaveLength(1);
  });

  it("keeps an actionable Odoo error response", async () => {
    const { odoo } = bridge([
      response(
        {
          arguments: ["product.product record 823 has a malformed Odoo Integration Key."],
          context: {},
          debug: "omitted from the public error",
          message: "product.product record 823 has a malformed Odoo Integration Key.",
          name: "odoo.exceptions.ValidationError",
        },
        422,
      ),
    ]);

    await expect(odoo.readCatalogBatch()).resolves.toMatchObject({
      _tag: "Failure",
      failure: {
        _tag: "OdooRequestRejected",
        exception: "odoo.exceptions.ValidationError",
        reason: "product.product record 823 has a malformed Odoo Integration Key.",
        status: 422,
      },
    });
  });

  it("rejects a response that does not match the Bridge Contract", async () => {
    const { odoo } = bridge([response({ items: [] })]);

    await expect(odoo.readCatalogBatch()).resolves.toMatchObject({
      _tag: "Failure",
      failure: { _tag: "InvalidCatalogBatchResponse" },
    });
  });

  it("reports an Odoo Integration Key used by two Variants", async () => {
    const firstVariant = catalogWire.items[0].variants[0];
    const secondVariant = catalogWire.items[0].variants[1];
    const ambiguousCatalog = {
      ...catalogWire,
      items: [
        {
          ...catalogWire.items[0],
          variants: [
            firstVariant,
            { ...secondVariant, integration_key: firstVariant.integration_key },
          ],
        },
      ],
    };
    const { odoo } = bridge([response(ambiguousCatalog)]);

    await expect(odoo.readCatalogBatch()).resolves.toMatchObject({
      _tag: "Failure",
      failure: {
        _tag: "AmbiguousCatalogIdentity",
        integrationKey: firstVariant.integration_key,
        records: [
          { id: firstVariant.id, model: "product.product" },
          { id: secondVariant.id, model: "product.product" },
        ],
      },
    });
  });

  it("does not include the API key in a transport error", async () => {
    const fetch: typeof globalThis.fetch = async () => {
      throw new Error(`request failed for ${API_KEY}`);
    };
    const odoo = odooBehind(fetch);

    const result = await odoo.readCatalogBatch();
    expect(result).toMatchObject({
      _tag: "Failure",
      failure: { _tag: "TransportFailed" },
    });
    expect(JSON.stringify(result)).not.toContain(API_KEY);
    expect(String(result)).not.toContain(API_KEY);
  });

  it.effect("maps a request timeout to a bridge error", () => {
    const fetch: typeof globalThis.fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      });
    const bridgeLayer = OdooBridge.layer({
      ...options,
      requestTimeout: "1 millis",
    }).pipe(Layer.provide(FetchHttpClient.layer));

    return Effect.gen(function* () {
      const fiber = yield* OdooBridge.readCatalogBatch().pipe(
        Effect.provide(bridgeLayer),
        Effect.provideService(FetchHttpClient.Fetch, fetch),
        Effect.result,
        Effect.forkChild,
      );
      yield* TestClock.adjust("1 millis");
      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({
        _tag: "Failure",
        failure: { _tag: "RequestTimedOut" },
      });
    }).pipe(Effect.provide(TestClock.layer()));
  });

  it.effect("keeps the request timeout active while it reads the response body", () => {
    const fetch: typeof globalThis.fetch = async () =>
      new Response(new ReadableStream<Uint8Array>({ start() {} }), {
        headers: { "Content-Type": "application/json" },
      });
    const bridgeLayer = OdooBridge.layer({
      ...options,
      requestTimeout: "1 millis",
    }).pipe(Layer.provide(FetchHttpClient.layer));

    return Effect.gen(function* () {
      const fiber = yield* OdooBridge.readCatalogBatch().pipe(
        Effect.provide(bridgeLayer),
        Effect.provideService(FetchHttpClient.Fetch, fetch),
        Effect.result,
        Effect.forkChild,
      );
      yield* TestClock.adjust("1 millis");
      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({
        _tag: "Failure",
        failure: { _tag: "RequestTimedOut" },
      });
    }).pipe(Effect.provide(TestClock.layer()));
  });
});

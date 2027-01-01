import { Schema } from "effect";

export const ODOO_BRIDGE_MODEL = "mze.medusa.bridge" as const;
export const ODOO_BRIDGE_MODULE = "mze_medusa_bridge" as const;
export const ODOO_CATALOG_METHOD = "read_catalog_batch" as const;
export const ODOO_IMAGE_METHOD = "read_image" as const;
export const ODOO_STOCK_METHOD = "read_stock" as const;
export const ODOO_CATALOG_CONTRACT_VERSION = "mze.odoo.catalog.v3" as const;
export const ODOO_IMAGE_CONTRACT_VERSION = "mze.odoo.image.v1" as const;
export const ODOO_STOCK_CONTRACT_VERSION = "mze.odoo.stock.v1" as const;

const OdooDateTime = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u),
).pipe(Schema.brand("@mze-store/odoo-bridge/OdooDateTime"));
export const DecimalSchema = Schema.String.check(Schema.isPattern(/^-?\d+(?:\.\d{1,6})?$/u)).pipe(
  Schema.brand("@mze-store/odoo-bridge/Decimal"),
);
const PositiveInt = Schema.Int.check(Schema.isGreaterThan(0));

export const OdooIntegrationKeySchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("@mze-store/odoo-bridge/OdooIntegrationKey"),
);
export type OdooIntegrationKey = Schema.Schema.Type<typeof OdooIntegrationKeySchema>;

export const OdooProductIdSchema = PositiveInt.pipe(
  Schema.brand("@mze-store/odoo-bridge/OdooProductId"),
);
export type OdooProductId = Schema.Schema.Type<typeof OdooProductIdSchema>;

export const OdooVariantIdSchema = PositiveInt.pipe(
  Schema.brand("@mze-store/odoo-bridge/OdooVariantId"),
);
export type OdooVariantId = Schema.Schema.Type<typeof OdooVariantIdSchema>;

export const OdooAttributeIdSchema = PositiveInt.pipe(
  Schema.brand("@mze-store/odoo-bridge/OdooAttributeId"),
);
export type OdooAttributeId = Schema.Schema.Type<typeof OdooAttributeIdSchema>;

export const OdooAttributeValueIdSchema = PositiveInt.pipe(
  Schema.brand("@mze-store/odoo-bridge/OdooAttributeValueId"),
);
export type OdooAttributeValueId = Schema.Schema.Type<typeof OdooAttributeValueIdSchema>;

export const OdooTemplateAttributeValueIdSchema = PositiveInt.pipe(
  Schema.brand("@mze-store/odoo-bridge/OdooTemplateAttributeValueId"),
);
export type OdooTemplateAttributeValueId = Schema.Schema.Type<
  typeof OdooTemplateAttributeValueIdSchema
>;

export const OdooPriceListIdSchema = PositiveInt.pipe(
  Schema.brand("@mze-store/odoo-bridge/OdooPriceListId"),
);
export type OdooPriceListId = Schema.Schema.Type<typeof OdooPriceListIdSchema>;

export const OdooPriceRuleIdSchema = PositiveInt.pipe(
  Schema.brand("@mze-store/odoo-bridge/OdooPriceRuleId"),
);
export type OdooPriceRuleId = Schema.Schema.Type<typeof OdooPriceRuleIdSchema>;

export const OdooTaxIdSchema = PositiveInt.pipe(Schema.brand("@mze-store/odoo-bridge/OdooTaxId"));
export type OdooTaxId = Schema.Schema.Type<typeof OdooTaxIdSchema>;

export const SourceRevisionSchema = Schema.Struct({
  changedAt: OdooDateTime,
  productId: OdooProductIdSchema,
}).pipe(
  Schema.encodeKeys({
    changedAt: "write_date",
    productId: "id",
  }),
);

export type SourceRevision = Schema.Schema.Type<typeof SourceRevisionSchema>;
export type SourceRevisionEncoded = Schema.Codec.Encoded<typeof SourceRevisionSchema>;

const CatalogBatchLimit = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }));

export const CatalogBatchInputSchema = Schema.Struct({
  cursor: Schema.optionalKey(Schema.NullOr(Schema.toType(SourceRevisionSchema))),
  limit: Schema.optionalKey(CatalogBatchLimit),
});

export type CatalogBatchInput = Schema.Schema.Type<typeof CatalogBatchInputSchema>;

export const CatalogBatchRequestSchema = Schema.Struct({
  cursor: Schema.NullOr(SourceRevisionSchema),
  limit: CatalogBatchLimit,
});

export type CatalogBatchRequest = Schema.Schema.Type<typeof CatalogBatchRequestSchema>;
export type CatalogBatchRequestEncoded = Schema.Codec.Encoded<typeof CatalogBatchRequestSchema>;

export const CatalogAttributeValueSchema = Schema.Struct({
  /** Such as `#b5651d`. Only for the attributes that Odoo shows with colours. */
  color: Schema.NullOr(Schema.NonEmptyString),
  id: OdooAttributeValueIdSchema,
  name: Schema.NonEmptyString,
  templateValueId: OdooTemplateAttributeValueIdSchema,
}).pipe(Schema.encodeKeys({ templateValueId: "template_value_id" }));

export type CatalogAttributeValue = Schema.Schema.Type<typeof CatalogAttributeValueSchema>;

export const CatalogAttributeSchema = Schema.Struct({
  id: OdooAttributeIdSchema,
  name: Schema.NonEmptyString,
  values: Schema.NonEmptyArray(CatalogAttributeValueSchema),
  variantCreationMode: Schema.Literals(["always", "dynamic", "never"]),
}).pipe(Schema.encodeKeys({ variantCreationMode: "variant_creation_mode" }));

export type CatalogAttribute = Schema.Schema.Type<typeof CatalogAttributeSchema>;

export const CatalogVariantAttributeValueSchema = Schema.Struct({
  attributeId: OdooAttributeIdSchema,
  valueId: OdooAttributeValueIdSchema,
}).pipe(
  Schema.encodeKeys({
    attributeId: "attribute_id",
    valueId: "value_id",
  }),
);

export type CatalogVariantAttributeValue = Schema.Schema.Type<
  typeof CatalogVariantAttributeValueSchema
>;

/** What an image is, in a few characters. Another image has another one, and none is `null`. */
const ImageChecksum = Schema.NullOr(Schema.NonEmptyString);

/** One line of the list in Odoo. */
export const SupplierBrandSchema = Schema.Struct({
  integrationKey: OdooIntegrationKeySchema,
  name: Schema.NonEmptyString,
}).pipe(Schema.encodeKeys({ integrationKey: "integration_key" }));

export type SupplierBrand = Schema.Schema.Type<typeof SupplierBrandSchema>;

export const CatalogTaxSchema = Schema.Struct({
  amount: DecimalSchema,
  amountType: Schema.Literals(["division", "fixed", "group", "percent"]),
  id: OdooTaxIdSchema,
  isBaseAffected: Schema.Boolean,
  includeBaseAmount: Schema.Boolean,
  name: Schema.NonEmptyString,
  parentTaxId: Schema.NullOr(OdooTaxIdSchema),
  priceIncluded: Schema.Boolean,
  sequence: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
}).pipe(
  Schema.encodeKeys({
    amountType: "amount_type",
    isBaseAffected: "is_base_affected",
    includeBaseAmount: "include_base_amount",
    parentTaxId: "parent_tax_id",
    priceIncluded: "price_included",
  }),
);

export type CatalogTax = Schema.Schema.Type<typeof CatalogTaxSchema>;

export const OdooFiscalPositionIdSchema = PositiveInt.pipe(
  Schema.brand("@mze-store/odoo-bridge/OdooFiscalPositionId"),
);
export type OdooFiscalPositionId = Schema.Schema.Type<typeof OdooFiscalPositionIdSchema>;

/** The Provinces where Odoo applies one set of taxes by itself. */
export const FiscalPositionSchema = Schema.Struct({
  id: OdooFiscalPositionIdSchema,
  name: Schema.NonEmptyString,
  /** ISO 3166-2 in lowercase, such as `es-tf`. */
  provinces: Schema.Array(Schema.String.check(Schema.isPattern(/^[a-z]{2}-[a-z0-9]{1,3}$/u))),
});

export type FiscalPosition = Schema.Schema.Type<typeof FiscalPositionSchema>;

/** The tax of one Product under one fiscal position. Without exactly one percent tax there is none. */
export const PositionTaxSchema = Schema.Struct({
  positionId: OdooFiscalPositionIdSchema,
  tax: Schema.NullOr(
    Schema.Struct({
      name: Schema.NonEmptyString,
      percent: DecimalSchema,
    }),
  ),
}).pipe(Schema.encodeKeys({ positionId: "position_id" }));

export type PositionTax = Schema.Schema.Type<typeof PositionTaxSchema>;

export const CatalogPriceListSchema = Schema.Struct({
  currency: Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/u)),
  id: OdooPriceListIdSchema,
  name: Schema.NonEmptyString,
});

export type CatalogPriceList = Schema.Schema.Type<typeof CatalogPriceListSchema>;

export const CatalogVariantSchema = Schema.Struct({
  active: Schema.Boolean,
  attributeValues: Schema.Array(CatalogVariantAttributeValueSchema),
  barcode: Schema.NullOr(Schema.NonEmptyString),
  id: OdooVariantIdSchema,
  integrationKey: OdooIntegrationKeySchema,
  /** Only its own image. Without one, Odoo shows the image of the Product. */
  image: ImageChecksum,
  internalReference: Schema.NullOr(Schema.NonEmptyString),
  model: Schema.Literal("product.product"),
  name: Schema.NonEmptyString,
  price: DecimalSchema,
  priceRuleId: Schema.NullOr(OdooPriceRuleIdSchema),
  saleOk: Schema.Boolean,
  writeDate: OdooDateTime,
}).pipe(
  Schema.encodeKeys({
    attributeValues: "attribute_values",
    integrationKey: "integration_key",
    internalReference: "default_code",
    priceRuleId: "price_rule_id",
    saleOk: "sale_ok",
    writeDate: "write_date",
  }),
);

export type CatalogVariant = Schema.Schema.Type<typeof CatalogVariantSchema>;

export const CatalogTemplateSchema = Schema.Struct({
  active: Schema.Boolean,
  attributes: Schema.Array(CatalogAttributeSchema),
  description: Schema.NullOr(Schema.String),
  id: OdooProductIdSchema,
  image: ImageChecksum,
  integrationKey: OdooIntegrationKeySchema,
  model: Schema.Literal("product.template"),
  name: Schema.NonEmptyString,
  /** What a Shopper pays, under each fiscal position of the batch. */
  positionTaxes: Schema.Array(PositionTaxSchema),
  saleOk: Schema.Boolean,
  /** The key of one that is in `supplierBrands`. */
  supplierBrand: Schema.NullOr(OdooIntegrationKeySchema),
  /** What Odoo has on the Product. They say what its price contains. */
  taxes: Schema.Array(CatalogTaxSchema),
  writeDate: OdooDateTime,
}).pipe(
  Schema.encodeKeys({
    integrationKey: "integration_key",
    positionTaxes: "position_taxes",
    saleOk: "sale_ok",
    supplierBrand: "supplier_brand",
    writeDate: "write_date",
  }),
);

export type CatalogTemplate = Schema.Schema.Type<typeof CatalogTemplateSchema>;

export const CatalogRecordReferenceSchema = Schema.Union([
  Schema.Struct({ id: OdooProductIdSchema, model: Schema.Literal("product.template") }),
  Schema.Struct({ id: OdooVariantIdSchema, model: Schema.Literal("product.product") }),
]);

export type CatalogRecordReference = Schema.Schema.Type<typeof CatalogRecordReferenceSchema>;

export const CatalogItemSchema = Schema.Struct({
  sourceRevision: SourceRevisionSchema,
  template: CatalogTemplateSchema,
  variants: Schema.NonEmptyArray(CatalogVariantSchema),
}).pipe(Schema.encodeKeys({ sourceRevision: "source_revision" }));

export type CatalogItem = Schema.Schema.Type<typeof CatalogItemSchema>;

export const CatalogBatchSchema = Schema.Struct({
  contractVersion: Schema.Literal(ODOO_CATALOG_CONTRACT_VERSION),
  /** The same as `positionTaxes`, for the delivery. */
  deliveryTaxes: Schema.Array(PositionTaxSchema),
  /** A Province that is absent has no rule in Odoo. */
  fiscalPositions: Schema.Array(FiscalPositionSchema),
  items: Schema.Array(CatalogItemSchema).check(Schema.isMaxLength(100)),
  nextCursor: Schema.NullOr(SourceRevisionSchema),
  priceList: CatalogPriceListSchema,
  pricedAt: OdooDateTime,
  /** The whole list on every page, also those without a Product. */
  supplierBrands: Schema.Array(SupplierBrandSchema),
}).pipe(
  Schema.encodeKeys({
    contractVersion: "contract_version",
    deliveryTaxes: "delivery_taxes",
    fiscalPositions: "fiscal_positions",
    nextCursor: "next_cursor",
    priceList: "price_list",
    pricedAt: "priced_at",
    supplierBrands: "supplier_brands",
  }),
);

export type CatalogBatch = Schema.Schema.Type<typeof CatalogBatchSchema>;
export type CatalogBatchEncoded = Schema.Codec.Encoded<typeof CatalogBatchSchema>;

/** Decode a Catalog Batch at a test, fixture, or durable storage boundary. */
export function decodeCatalogBatch(input: CatalogBatchEncoded): CatalogBatch {
  return Schema.decodeUnknownSync(CatalogBatchSchema)(input);
}

/** The image of one Product or Variant, as somebody uploaded it. */
export const ImageSchema = Schema.Struct({
  checksum: Schema.NonEmptyString,
  content: Schema.Uint8ArrayFromBase64,
  contractVersion: Schema.Literal(ODOO_IMAGE_CONTRACT_VERSION),
  mimeType: Schema.NonEmptyString,
}).pipe(Schema.encodeKeys({ contractVersion: "contract_version", mimeType: "mime_type" }));

export type Image = Schema.Schema.Type<typeof ImageSchema>;
export type ImageEncoded = Schema.Codec.Encoded<typeof ImageSchema>;

export const VariantStockSchema = Schema.Struct({
  /**
   * What is on hand, minus what Odoo already reserved. Less than zero when the
   * till sold more than Odoo counted, and `null` when nobody counts the Product.
   */
  free: Schema.NullOr(DecimalSchema),
  integrationKey: OdooIntegrationKeySchema,
}).pipe(Schema.encodeKeys({ integrationKey: "integration_key" }));

export type VariantStock = Schema.Schema.Type<typeof VariantStockSchema>;

/** The stock of every Variant that Odoo sells, at one moment. A Variant that is absent is not sold. */
export const StockReadingSchema = Schema.Struct({
  contractVersion: Schema.Literal(ODOO_STOCK_CONTRACT_VERSION),
  /** The Orders, out of those the caller named, whose pieces these numbers already leave out. */
  countedOrders: Schema.Array(Schema.String),
  readAt: OdooDateTime,
  variants: Schema.Array(VariantStockSchema),
}).pipe(
  Schema.encodeKeys({
    contractVersion: "contract_version",
    countedOrders: "counted_orders",
    readAt: "read_at",
  }),
);

export type StockReading = Schema.Schema.Type<typeof StockReadingSchema>;
export type StockReadingEncoded = Schema.Codec.Encoded<typeof StockReadingSchema>;

/** One real answer with the catalog and one with the stock, as proof that Odoo keeps the contract. */
export interface BridgeContractCheck {
  readonly catalog: CatalogBatch;
  readonly stock: StockReading;
}

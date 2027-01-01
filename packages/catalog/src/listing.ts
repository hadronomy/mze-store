import { Schema } from "effect";
import { Images, Information } from "./information";
import * as Relation from "./relation";
import { TaxClass } from "./tax";

export const ProductId = Schema.NonEmptyString.pipe(Schema.brand("ProductId"));
export type ProductId = typeof ProductId.Type;

export const VariantId = Schema.NonEmptyString.pipe(Schema.brand("VariantId"));
export type VariantId = typeof VariantId.Type;

export const SalesChannelId = Schema.NonEmptyString.pipe(Schema.brand("SalesChannelId"));
export type SalesChannelId = typeof SalesChannelId.Type;

export const Sku = Schema.NonEmptyString.pipe(Schema.brand("Sku"));
export type Sku = typeof Sku.Type;

export const Barcode = Schema.NonEmptyString.pipe(Schema.brand("Barcode"));
export type Barcode = typeof Barcode.Type;

/** Without tax, in the currency of the shop. */
export const Price = Schema.Finite.check(Schema.isGreaterThan(0)).pipe(Schema.brand("Price"));
export type Price = typeof Price.Type;

/** What Odoo asks for a Variant while the shop waits for an Operator. “none” takes the price away. */
export const Proposal = Schema.Union([Price, Schema.Literal("none")]);
export type Proposal = typeof Proposal.Type;

/** What a Variant is for each option: option title to value. */
export const Choice = Schema.Record(Schema.String, Schema.String);
export type Choice = typeof Choice.Type;

export const Product = Schema.Struct({
  id: Relation.Key(ProductId),
  ...Information.fields,
  /** The Operator's. */
  status: Schema.Literals(["draft", "proposed", "published", "rejected"]),
  /** Absent when Odoo does not sell the Product. */
  channel: Schema.optionalKey(SalesChannelId),
  /** Odoo does not sell the Product any more, and the shop still does until an Operator agrees. */
  proposal: Schema.optionalKey(Schema.Literal("leave")),
  /** From Odoo. Without one, Medusa charges the default rate of the place. */
  taxes: Schema.optionalKey(TaxClass),
  /** Option title to its values, in the order that a Shopper sees. */
  options: Schema.Record(Schema.String, Schema.Array(Schema.String)),
});
export interface Product extends Schema.Schema.Type<typeof Product> {}

export const Variant = Schema.Struct({
  id: Relation.Key(VariantId),
  product: ProductId,
  choice: Choice,
  /** What the shop charges. Nobody can buy a Variant without a price. */
  price: Schema.optionalKey(Price),
  proposal: Schema.optionalKey(Proposal),
  sku: Relation.Unique(Sku),
  barcode: Relation.Unique(Barcode),
  /** The SKU of the Inventory Item. Medusa keeps it apart from the Variant's, and it is unique too. */
  stock: Relation.Unique(Sku),
  /** Only its own. They follow the same rule as the words of the Product. */
  images: Images,
  odoo: Schema.Struct({ images: Images }),
});
export interface Variant extends Schema.Schema.Type<typeof Variant> {}

/** What the shop sells. */
export const Listing = Relation.make({ Product, Variant });

type Models = typeof Listing.models;
export type Listings<Moment extends string> = Relation.State<Models, Moment>;
export type ListingChange<
  From extends string = Relation.AnyMoment,
  To extends string = Relation.AnyMoment,
> = Relation.Change<Models, From, To>;
export type ListingStep = Relation.Step<Models>;

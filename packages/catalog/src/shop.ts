import { Context, Data } from "effect";
import type { Effect, HashSet } from "effect";
import type { Image } from "@mze-store/odoo-bridge";
import type { ImageId, SupplierBrand } from "./information";
import type { Listing, ProductId, SalesChannelId, VariantId } from "./listing";
import type * as Relation from "./relation";
import type { Region, Rules } from "./tax";

/** The shop did not answer. Nothing says how much of a write it kept. */
export class ShopFailed extends Data.TaggedError("ShopFailed")<{ readonly message: string }> {}

/** The shop refused one Product and kept what it had. The others went on. */
export interface Refused {
  readonly product: ProductId;
  readonly reason: string;
}

/** What Odoo decides, and no single Product has. */
export interface Common {
  /** The tax of a delivery. */
  readonly delivery: Rules["delivery"];
  /** Where nobody can send an Order, because Odoo has no tax for it. */
  readonly untaxed: Rules["untaxed"];
  /** The whole list, also those without a Product. */
  readonly supplierBrands: ReadonlyArray<SupplierBrand>;
}

export interface Interface extends Relation.Store<
  typeof Listing.models,
  ReadonlyArray<Refused>,
  ShopFailed
> {
  readonly channel: SalesChannelId;
  /** Lowercase ISO 4217. */
  readonly currency: string;
  readonly taxRegions: ReadonlyArray<Region>;
  /** Brings what Odoo says about the whole shop. It does nothing when nothing changed. */
  readonly follow: (odoo: Common) => Effect.Effect<void, ShopFailed>;
  /** The images of Odoo that the shop has a file of. */
  readonly pictures: Effect.Effect<ReadonlySet<ImageId>, ShopFailed>;
  /** Keeps a file of an image, for the Products that will show it. */
  readonly keepPicture: (image: Image) => Effect.Effect<void, ShopFailed>;
  /** The Variants in open Orders. They must stay until somebody ships them. */
  readonly ordered: Effect.Effect<HashSet.HashSet<VariantId>, ShopFailed>;
  readonly nextProductId: Effect.Effect<ProductId>;
  readonly nextVariantId: Effect.Effect<VariantId>;
}

/** The store that Shoppers see. */
export class Service extends Context.Service<Service, Interface>()("@mze-store/catalog/Shop") {}

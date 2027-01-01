import { Context, Data } from "effect";
import type { Effect, HashSet } from "effect";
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

export interface Interface extends Relation.Store<
  typeof Listing.models,
  ReadonlyArray<Refused>,
  ShopFailed
> {
  readonly channel: SalesChannelId;
  /** Lowercase ISO 4217. */
  readonly currency: string;
  readonly taxRegions: ReadonlyArray<Region>;
  /**
   * Gives a delivery the tax that Odoo has for it, and stops the sales to the
   * Provinces that Odoo has no tax for. It does nothing when nothing changed.
   */
  readonly follow: (rules: Pick<Rules, "delivery" | "untaxed">) => Effect.Effect<void, ShopFailed>;
  /** The Variants in open Orders. They must stay until somebody ships them. */
  readonly ordered: Effect.Effect<HashSet.HashSet<VariantId>, ShopFailed>;
  readonly nextProductId: Effect.Effect<ProductId>;
  readonly nextVariantId: Effect.Effect<VariantId>;
}

/** The store that Shoppers see. */
export class Service extends Context.Service<Service, Interface>()("@mze-store/catalog/Shop") {}

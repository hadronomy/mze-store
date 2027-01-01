import { Context, Data } from "effect";
import type { Effect } from "effect";
import type { ListingChange, ProductId, VariantId } from "./listing";
import type { Facts, Roles } from "./roles";

/** One Odoo record and the Medusa record that stands for it in one part of its Product. */
export type Mapping = {
  readonly odooKey: string;
  readonly odooId: number;
  /** The key of the part. Empty when nothing divides the Odoo Product. */
  readonly part: string;
} & (
  | { readonly kind: "product"; readonly medusaId: ProductId }
  | { readonly kind: "variant"; readonly medusaId: VariantId }
);

export class HistoryFailed extends Data.TaggedError("HistoryFailed")<{
  readonly message: string;
}> {}

export interface Interface {
  readonly mappings: Effect.Effect<ReadonlyArray<Mapping>, HistoryFailed>;
  /**
   * Saves what an import is about to do, before its first write. A new mapping
   * replaces the earlier one of the same Odoo record and part. The others stay,
   * so a Product that an Operator divides, and later puts together again, comes
   * back with its old records.
   */
  readonly record: (intent: {
    readonly change: ListingChange<"Live", "Wanted">;
    readonly mappings: ReadonlyArray<Mapping>;
  }) => Effect.Effect<void, HistoryFailed>;
  /** The Attribute Roles that an Operator chose, by the Integration Key of the Odoo Product. */
  readonly roles: Effect.Effect<ReadonlyMap<string, Roles>, HistoryFailed>;
  /** Saves what an Operator needs to choose roles. */
  readonly remember: (seen: ReadonlyArray<Seen>) => Effect.Effect<void, HistoryFailed>;
}

/** What makes an Odoo Product, as the latest import saw it. */
export interface Seen {
  readonly odooKey: string;
  readonly odooId: number;
  readonly facts: Facts;
}

/** What the shop remembers about its imports. */
export class Service extends Context.Service<Service, Interface>()("@mze-store/catalog/History") {}

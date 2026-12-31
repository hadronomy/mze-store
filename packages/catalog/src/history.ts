import { Context, Data } from "effect";
import type { Effect } from "effect";
import type { ListingChange, ProductId, VariantId } from "./listing";

/** One Odoo record and the one Medusa record that stands for it. */
export type Mapping = { readonly odooKey: string; readonly odooId: number } & (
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
   * replaces the earlier one of the same Odoo record.
   */
  readonly record: (intent: {
    readonly change: ListingChange<"Live", "Wanted">;
    readonly mappings: ReadonlyArray<Mapping>;
  }) => Effect.Effect<void, HistoryFailed>;
}

/** What the shop remembers about its imports. */
export class Service extends Context.Service<Service, Interface>()("@mze-store/catalog/History") {}

import { Effect, HashMap } from "effect";
import type { Differ } from "effect";
import { Listing, Price, Variant } from "~/listing";
import type { ProductId, VariantId } from "~/listing";
import * as Relation from "~/relation";

type G = typeof Listing.models;
declare const live: Relation.State<G, "Live">;
declare const wanted: Relation.State<G, "Wanted">;
declare const shop: Relation.Store<G>;
declare const product: typeof ProductId.Type;
declare const variant: typeof VariantId.Type;

export const differ: Differ.Differ<Relation.State<G>, Relation.Change<G>> = Listing;
export const names: Relation.UniqueOf<typeof Variant> = "sku" satisfies "sku" | "barcode";
const change = Listing.diff(live, wanted);
export const ok = Listing.converge(live, wanted, shop.write);
HashMap.get(live.Variant, variant);

// @ts-expect-error a Product ID does not find a Variant
HashMap.get(live.Variant, product);
// @ts-expect-error the shop would go back to Odoo's place
Listing.converge(wanted, live, shop.write);
// @ts-expect-error only converge makes a safe step
shop.write({ put: { Product: [], Variant: [] }, remove: { Product: [], Variant: [] }, next: live });
// @ts-expect-error the ends do not meet
Listing.combine(change, change);
// @ts-expect-error only text can be unique: a price is a number
Relation.Unique(Price);
// @ts-expect-error a Variant always has a Product and a choice
Variant.make({ id: variant });
const edit = Relation.Edit(Variant);
declare const one: Relation.Edit<typeof Variant>;
export const label = edit.match(one, {
  Added: ({ after }) => after.sku,
  Changed: ({ before }) => before.sku,
  Removed: () => "gone",
});
// @ts-expect-error a case is missing
edit.match(one, { Added: () => 1, Changed: () => 2 });
export const unused = Effect.void;

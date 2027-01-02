import type { Taxes } from "@mze-store/catalog";

/*
 * What the Odoo route answers, for the route and for the admin pages that read
 * it. Dates are ISO strings.
 */

export type OdooStatus =
  /** Medusa has no API key, so it cannot check. */
  | { readonly state: "not connected" }
  /** Nothing was checked since Automatic is on. */
  | { readonly state: "unknown" }
  | {
      readonly state: "off";
      readonly since: string;
      readonly operator: string | null;
      /** An Undo switched it off, because the next check would bring the same change again. */
      readonly is_undo: boolean;
    }
  | { readonly state: "answered"; readonly since: string; readonly checked_at: string }
  | {
      readonly state: "silent" | "stuck";
      readonly since: string;
      readonly checked_at: string;
      readonly reason: string;
    };

/** A time in which every check ended in the same way. Between two of them, nobody knows. */
export interface Stretch {
  readonly state: "answered" | "silent" | "stuck" | "off";
  readonly from: string;
  readonly until: string;
}

export interface CatalogChange {
  readonly at: string;
  readonly product_count: number;
}

/** What the web sells from the shelves of the shop, and how well Medusa knows them. */
export interface StockStatus {
  /** Nothing was ever read, or the latest number is new enough, or it is too old to sell the last pieces. */
  readonly state: "unread" | "following" | "blind";
  /** Odoo says at once when its stock changes. Without that, Medusa asks each minute. */
  readonly is_live: boolean;
  readonly read_at: string | null;
  /** Why the latest try brought nothing. */
  readonly reason: string | null;
  readonly latest_change: { readonly at: string; readonly variant_count: number } | null;
  /** The pieces of each Variant that stay for the till. */
  readonly keep_back: number;
  /** The Variants that Odoo sells and does not count. The web does not sell them. */
  readonly uncounted_count: number;
  /** The scarce Variants that are not for sale while Odoo is silent. */
  readonly stopped_count: number;
  readonly shortages: ReadonlyArray<{
    readonly id: string;
    readonly order_id: string;
    readonly order_number: number;
    readonly product: string;
    readonly needs: number;
    readonly has: number;
  }>;
}

/** The Orders, Parcels and refunds that Medusa tells Odoo about. */
export interface OrdersStatus {
  readonly latest: { readonly at: string; readonly order_number: number } | null;
  /** The Orders that Odoo does not know all about yet. */
  readonly waiting_count: number;
  /** What Medusa cannot finish alone. */
  readonly problems: ReadonlyArray<{
    readonly order_id: string;
    readonly order_number: number;
    /** Refused by Odoo, without an answer for too long, or with an Invoice that reached nobody. */
    readonly what: "refused" | "late" | "undelivered";
    readonly kind: "order" | "parcel" | "cancellation" | "refund";
    /** How many have the same problem. */
    readonly count: number;
    readonly reason: string;
  }>;
}

/** Where the shop sells nothing, or does not deliver, until somebody corrects it in Odoo. */
export interface TaxGap {
  readonly reason: Taxes.Untaxed["reason"];
  /** Service Zones, or some Provinces of one. */
  readonly places: ReadonlyArray<string>;
}

export interface OdooResponse {
  readonly status: OdooStatus;
  /** An import runs now. */
  readonly is_checking: boolean;
  /** `null` when there is none. */
  readonly next_check_at: string | null;
  readonly latest_change: CatalogChange | null;
  readonly stock: StockStatus;
  readonly orders: OrdersStatus;
  readonly tax_gaps: ReadonlyArray<TaxGap>;
  /** The last 24 hours, the oldest first. */
  readonly day: {
    readonly from: string;
    readonly until: string;
    readonly check_every_ms: number;
    readonly stretches: ReadonlyArray<Stretch>;
    readonly changes: ReadonlyArray<CatalogChange>;
  };
}

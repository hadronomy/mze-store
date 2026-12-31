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

export interface OdooResponse {
  readonly status: OdooStatus;
  /** An import runs now. */
  readonly is_checking: boolean;
  /** `null` when there is none. */
  readonly next_check_at: string | null;
  readonly latest_change: CatalogChange | null;
  /** The last 24 hours, the oldest first. */
  readonly day: {
    readonly from: string;
    readonly until: string;
    readonly check_every_ms: number;
    readonly stretches: ReadonlyArray<Stretch>;
    readonly changes: ReadonlyArray<CatalogChange>;
  };
}

/** One thing that happened to an Order, and how far Odoo got with it. Dates are ISO strings. */
export interface OrderSync {
  readonly id: string;
  readonly kind: "order" | "parcel" | "cancellation" | "refund";
  /**
   * `waiting` has a next try. `blocked` comes after the Order, and Odoo does not
   * have that yet. `dropped` never goes to Odoo.
   */
  readonly state: "accepted" | "waiting" | "blocked" | "refused" | "dropped";
  readonly happened_at: string;
  readonly accepted_at: string | null;
  /** Only after a try that did not work. */
  readonly next_try_at: string | null;
  /** Why the latest try did not work. For an accepted one it is about the Invoice. */
  readonly reason: string | null;
  readonly sale_name: string | null;
  /** The Invoice, or the credit note of a refund. */
  readonly invoice_number: string | null;
}

export interface OrderOdooResponse {
  /** The oldest first. Nothing for an Order that costs nothing. */
  readonly records: ReadonlyArray<OrderSync>;
}

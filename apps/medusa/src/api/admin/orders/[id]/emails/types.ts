/** What an Operator can know about one email to the Shopper of an Order. */
export interface OrderEmail {
  readonly kind: "order-confirmation" | "on-its-way" | "ready-in-shop" | "invoice" | "credit-note";
  /** The ID of the Order, the parcel, or the Sync Record of the Invoice. */
  readonly about: string;
  /** `none` until the first one. `sending` also covers the time between two tries. */
  readonly state: "none" | "sending" | "sent" | "failed";
  /** Where the latest one went. */
  readonly to: string | null;
  /** When Medusa wrote the latest one, as an ISO string. */
  readonly at: string | null;
}

export interface OrderEmailsResponse {
  /** The Order Confirmation, then each parcel, then each Invoice and credit note. */
  readonly emails: ReadonlyArray<OrderEmail>;
}

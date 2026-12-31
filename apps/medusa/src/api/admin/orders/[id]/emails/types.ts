/** What an Operator can know about one email to the Shopper of an Order. */
export interface OrderEmail {
  readonly kind: "order-confirmation" | "on-its-way" | "ready-in-shop";
  /** The parcel that the email is about. Nothing for the Order Confirmation. */
  readonly fulfillment_id: string | null;
  /** `none` until the first one. `sending` also covers the time between two tries. */
  readonly state: "none" | "sending" | "sent" | "failed";
  /** Where the latest one went. */
  readonly to: string | null;
  /** When Medusa wrote the latest one, as an ISO string. */
  readonly at: string | null;
}

export interface OrderEmailsResponse {
  /** In the order of the way: the Order Confirmation, then each parcel. */
  readonly emails: ReadonlyArray<OrderEmail>;
}

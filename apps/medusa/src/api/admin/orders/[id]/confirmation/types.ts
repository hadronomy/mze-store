/** What an Operator can know about the Order Confirmation of an Order. */
export interface OrderConfirmation {
  /** `none` until the first email. `sending` also covers the time between two tries. */
  readonly state: "none" | "sending" | "sent" | "failed";
  /** Where the latest one went. */
  readonly to: string | null;
  /** When Medusa wrote the latest one, as an ISO string. */
  readonly at: string | null;
}

export interface OrderConfirmationResponse {
  readonly order_confirmation: OrderConfirmation;
}

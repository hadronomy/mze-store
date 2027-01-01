/** What the server knows about the services that a checkout needs. */
export interface CheckoutStatusResponse {
  readonly payment: {
    /** Test mode takes no money. */
    readonly mode: "off" | "test" | "live";
    /** What Stripe offers a Shopper, by its Stripe name. Absent when Stripe does not say. */
    readonly methods: ReadonlyArray<string> | null;
  };
  readonly emails: {
    readonly is_on: boolean;
    readonly from: string | null;
    /** The one that the shop wrote last, for any Order. */
    readonly latest: {
      readonly kind:
        | "order-confirmation"
        | "on-its-way"
        | "ready-in-shop"
        | "invoice"
        | "credit-note";
      /** `sending` also covers the time between two tries. */
      readonly state: "sending" | "sent" | "failed";
      readonly at: string;
    } | null;
  };
}

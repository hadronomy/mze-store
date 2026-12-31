/** What an Operator needs at the counter to give a parcel to its Shopper. */
export interface Handover {
  readonly fulfillment_id: string;
  readonly order_id: string;
  readonly order_number: number;
  readonly shopper: string;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    /** Nothing when the Product has one Variant only. */
    readonly variant: string | null;
    readonly quantity: number;
    readonly picture: string | null;
  }>;
  readonly is_whole_order: boolean;
  readonly is_cancelled: boolean;
  /** An ISO string, once the Shopper has the parcel. */
  readonly handed_over_at: string | null;
}

export interface HandoverResponse {
  readonly handover: Handover;
}

/** How far the open request of a person is. */
export interface OpenErasure {
  readonly id: string;
  readonly state: "waiting" | "working";
  readonly asked_at: string;
  readonly due_at: string;
  /** The Orders that must end first, by number. */
  readonly waits_for: ReadonlyArray<number>;
}

/** What the card on the page of a Customer shows. */
export interface PersonalDataResponse {
  /** How many things the shop has about the person, place by place. All zero after an Erasure. */
  readonly has: Readonly<
    Record<"account" | "payers" | "customers" | "carts" | "parcels" | "emails" | "orders", number>
  >;
  /** The Orders that an Erasure would wait for, by number. */
  readonly open_orders: ReadonlyArray<number>;
  /** When an Erasure that starts now would go, if no Order holds it up. */
  readonly would_go_at: string;
  readonly erasure: OpenErasure | null;
}

/** One line of the list of Erasures. */
export interface ErasureLine extends Pick<OpenErasure, "id" | "asked_at" | "due_at" | "waits_for"> {
  readonly state: "waiting" | "working" | "done" | "stopped";
  readonly customer_id: string;
  /** Until the Erasure is done. After that nobody knows it. */
  readonly email: string | null;
  /** The Operator who asked for the person. Nothing when the person asked. */
  readonly by: string | null;
  /** The last day that the law gives for an answer. */
  readonly answer_by: string;
  readonly ended_at: string | null;
  readonly has_copy: boolean;
}

export interface ErasuresResponse {
  readonly erasures: ReadonlyArray<ErasureLine>;
  readonly count: number;
  /** How many Sealed Copies the shop has, also of Orders that got old. */
  readonly copies: number;
}

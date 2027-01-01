import { Duration } from "effect";

type Method = "GET" | "POST" | "DELETE";

/**
 * One address of the admin API. `:id` stands for one part, and a last `/*` for
 * every address below, with the address itself. A field between braces narrows it
 * to the requests that send that field: `POST /admin/products/:id {status}`.
 */
export type Address = `${Method} /${string}`;

/** One thing that a person can do, in the words of the shop. */
export interface Ability<out Id extends string = string> {
  readonly id: Id;
  /** As a choice on the Access page: “Give money back”. */
  readonly title: string;
  /** As a fact in the Activity: “gave money back”. */
  readonly did: string;
  readonly opens: ReadonlyArray<Address>;
  /**
   * The private data that its pages show, by entity. Medusa lets a request follow
   * links from one record to another, so an address alone does not keep them closed.
   */
  readonly shows: ReadonlyArray<string>;
  readonly needs: ReadonlyArray<Ability>;
  /** How old the last passkey check can be. */
  readonly proof: Duration.Duration | undefined;
  /** Whether a person can have it for a short time, without their group. */
  readonly canLend: boolean;
}

export interface Options {
  readonly title: string;
  readonly did: string;
  readonly opens: ReadonlyArray<Address>;
  readonly shows?: ReadonlyArray<string>;
  readonly needs?: ReadonlyArray<Ability>;
  readonly proof?: Duration.Input;
  readonly canLend?: boolean;
}

/**
 * Declares an Ability. `needs` takes Abilities that exist already, so two of them
 * can never need each other.
 *
 * @example
 * ```ts
 * const see = Ability.make("orders.see", {
 *   title: "See Orders",
 *   did: "looked at an Order",
 *   opens: ["GET /admin/orders/*"],
 *   shows: ["Order", "Customer"],
 * });
 * const refund = Ability.make("orders.refund", {
 *   title: "Give money back",
 *   did: "gave money back",
 *   opens: ["POST /admin/payments/:id/refund"],
 *   needs: [see],
 *   proof: "15 minutes",
 * });
 * ```
 */
export const make = <const Id extends `${string}.${string}`>(
  id: Id,
  { title, did, opens, shows = [], needs = [], proof, canLend = true }: Options,
): Ability<Id> => ({
  id,
  title,
  did,
  opens,
  shows,
  needs,
  proof: proof === undefined ? undefined : Duration.fromInputUnsafe(proof),
  canLend,
});

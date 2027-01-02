import { Duration } from "effect";
import { addressesOf } from "./route";
import type { Address, Routes } from "./route";

/** One thing that a person can do, in the words of the shop. */
export interface Ability<
  out Id extends string = string,
  out A extends Address = Address,
  out Kind extends string = string,
> {
  readonly id: Id;
  /** As a choice on the Access page: “Give money back”. */
  readonly title: string;
  /** As a fact in the Activity: “gave money back”. */
  readonly did: string;
  readonly opens: ReadonlyArray<A>;
  /**
   * The private data that its pages show, by entity. Medusa lets a request follow
   * links from one record to another, so an address alone does not keep them closed.
   */
  readonly shows: ReadonlyArray<Kind>;
  readonly needs: ReadonlyArray<Ability>;
  /** How old the last passkey check can be. */
  readonly proof: Duration.Duration | undefined;
  /** Whether a person can have it for a short time, without their group. */
  readonly canLend: boolean;
}

export interface Options<A extends Address, Kind extends string> {
  readonly title: string;
  readonly did: string;
  readonly opens: ReadonlyArray<Routes<A>>;
  readonly shows?: ReadonlyArray<Kind>;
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
 *   opens: [Route.reads(orders, returns)],
 *   shows: ["Order", "Customer"],
 * });
 * const refund = Ability.make("orders.refund", {
 *   title: "Give money back",
 *   did: "gave money back",
 *   opens: [payments.pick(["POST /:id/refund"])],
 *   needs: [see],
 *   proof: "15 minutes",
 * });
 * ```
 */
export const make = <
  const Id extends `${string}.${string}`,
  A extends Address = never,
  const Kind extends string = never,
>(
  id: Id,
  { title, did, opens, shows = [], needs = [], proof, canLend = true }: Options<A, Kind>,
): Ability<Id, A, Kind> => ({
  id,
  title,
  did,
  opens: addressesOf(opens),
  shows,
  needs,
  proof: proof === undefined ? undefined : Duration.fromInputUnsafe(proof),
  canLend,
});

import { Schema } from "effect";
import type { Effect } from "effect";
import type { Labels, Sheet } from "./labels";
import type { Declined, Parcel, Sent } from "./parcel";

/** The company knows who asks, and says no. Only the shop can change that. */
export class Refused extends Schema.TaggedError<Refused>()("Refused", {
  /** What the company said, in its own words. */
  said: Schema.String,
  /** The fields that the company means. Empty when it does not say. */
  about: Schema.Array(Schema.String),
}) {
  override get message(): string {
    return this.said;
  }
}

/** Nothing came back that says yes or no. Later it can work. */
export class NoAnswer extends Schema.TaggedError<NoAnswer>()("NoAnswer", {
  why: Schema.String,
}) {
  override get message(): string {
    return this.why;
  }
}

/** Everything that can go wrong when a company gets a Parcel. */
export type No = Refused | Declined | NoAnswer;

/** A Carrier, asked with the account of the shop. */
export interface Connection {
  /** Asks something that changes nothing, only to see if the company accepts the account. */
  readonly check: Effect.Effect<void, Refused | NoAnswer>;
}

export interface Printer {
  /**
   * Tells the company about a Parcel. After a `NoAnswer` nobody knows if the company has it: a second
   * try can make a second label.
   */
  readonly send: (parcel: Parcel) => Effect.Effect<Sent, No>;
  /**
   * The labels of all the boxes, as one PDF for the paper that is in the printer. It can be asked
   * again until the company has the boxes.
   */
  readonly print: (sent: Sent, sheet: Sheet) => Effect.Effect<Uint8Array, No>;
}

export interface Canceller {
  /** Makes the company forget a Parcel that it does not have yet. A second time changes nothing. */
  readonly cancel: (sent: Sent) => Effect.Effect<void, No>;
}

/** The company has no way to forget a Parcel, so there is nothing to call. */
interface Keeper {
  readonly cancel?: undefined;
}

/** What the code of a company has to do, from what its declaration says that it can. */
export type Does<Can extends Labels | undefined> = Connection &
  (Can extends Labels ? Printer & (Can["cancels"] extends true ? Canceller : Keeper) : unknown);

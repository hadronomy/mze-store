import { Schema } from "effect";
import type { Effect } from "effect";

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

/** A Carrier, asked with the account of the shop. */
export interface Connection {
  /** Asks something that changes nothing, only to see if the company accepts the account. */
  readonly check: Effect.Effect<void, Refused | NoAnswer>;
}

import { Predicate } from "effect";

/** The message of a caught value. A workflow returns its errors as plain objects. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- JavaScript can throw anything.
export const messageOf = (error: unknown): string =>
  Predicate.hasProperty(error, "message") ? String(error.message) : String(error);

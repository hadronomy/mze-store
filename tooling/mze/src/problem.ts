import { Array, Cause, Option, Predicate, Runtime } from "effect";

export type help = "~mze/help";

/**
 * What a person or an agent does about an error, as one instruction with its
 * command between backticks. Omit it when there is nothing to do.
 *
 * ```ts
 * override get [help]() {
 *   return "Run `bun run mze env` to see the names.";
 * }
 * ```
 */
export const help: help = "~mze/help";

declare global {
  interface Error {
    readonly [help]?: string | undefined;
  }
}

/** One failure, ready to show. */
export interface Problem {
  /** What failed, and then each cause of it. */
  readonly reasons: ReadonlyArray<string>;
  readonly help: ReadonlyArray<string>;
}

const textOf = ({ message, name }: Error) => (message === "" ? name : message);

const chainOf = (error: Error): ReadonlyArray<Error> => [
  error,
  ...Array.unfold(error, ({ cause }) =>
    Predicate.isError(cause) ? Option.some([cause, cause] as const) : Option.none(),
  ),
];

export const of = (error: Error): Problem => {
  const chain = chainOf(error);
  return {
    reasons: chain
      .map(textOf)
      // Many errors already include their cause in their own message.
      .filter((text, index, all) => index === 0 || !all[index - 1]?.includes(text)),
    help: Array.dedupe(chain.flatMap((each) => each[help] ?? [])),
  };
};

/** Every failure to show. An error with `Runtime.errorReported` as `false` is on the screen already. */
export const all = (cause: Cause.Cause<unknown>): ReadonlyArray<Problem> =>
  cause.reasons.flatMap((reason) => {
    if (Cause.isInterruptReason(reason)) {
      return [];
    }
    const only = Cause.fromReasons([reason]);
    const error = Cause.squash(only);
    if (!Runtime.getErrorReported(error)) {
      return [];
    }
    // A defect is a fault in this program, and only its stack says where.
    return Cause.isDieReason(reason) || !Predicate.isError(error)
      ? [{ reasons: [Cause.pretty(only)], help: [] }]
      : [of(error)];
  });

export * as Problem from "./problem.ts";

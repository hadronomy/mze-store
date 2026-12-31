import { Chalk, chalkStderr } from "chalk";
import type { ChalkInstance } from "chalk";
import {
  Context,
  Effect,
  Layer,
  Option,
  Predicate,
  Ref,
  Runtime,
  Schema,
  Stdio,
  Stream,
} from "effect";
import type { PlatformError } from "effect/PlatformError";

import { paint } from "./text.ts";
import type { Line } from "./text.ts";

export type StreamName = "stderr" | "stdout";

/** The exit code of a program that SIGPIPE stops, which a shell expects from `mze env | head`. */
const BROKEN_PIPE = 141;

export class Unwritable extends Schema.TaggedError<Unwritable, { readonly brand: unique symbol }>()(
  "Unwritable",
  {
    stream: Schema.Literals(["stderr", "stdout"]),
    reason: Schema.String,
    /** The reader left. That is its choice and not an error, so nothing reports it. */
    isClosed: Schema.Boolean,
  },
) {
  override readonly [Runtime.errorExitCode] = this.isClosed ? BROKEN_PIPE : 1;
  override readonly [Runtime.errorReported] = !this.isClosed;
  override get message() {
    return `Could not write to ${this.stream}: ${this.reason}`;
  }
}

/** One of the two output streams. */
export interface Lane {
  /** The width, only when a terminal shows this stream. Read it again to follow a resize. */
  readonly columns: Effect.Effect<Option.Option<number>>;
  readonly paint: (lines: ReadonlyArray<Line>) => string;
  readonly write: (text: string) => Effect.Effect<void, Unwritable>;
}

export type Interface = Readonly<Record<StreamName, Lane>>;

export class Service extends Context.Service<Service, Interface>()("mze/Terminal") {}

const FALLBACK_COLUMNS = 80;

/** Some pseudo-terminals, such as `script`, report a width of 0. No text fits in that. */
export const usableColumns = (reported: number | undefined): number =>
  reported !== undefined && reported > 0 ? reported : FALLBACK_COLUMNS;

const isBrokenPipe = ({ reason: { cause } }: PlatformError) =>
  Predicate.hasProperty(cause, "code") && cause.code === "EPIPE";

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const stdio = yield* Stdio.Stdio;

    const lane = (
      stream: StreamName,
      isTerminal: Effect.Effect<boolean>,
      colors: ChalkInstance,
    ): Lane => ({
      columns: Effect.map(isTerminal, (yes) =>
        yes ? Option.some(usableColumns(process[stream].columns)) : Option.none(),
      ),
      paint: (lines) => paint(lines, colors),
      write: (text) =>
        text === ""
          ? Effect.void
          : Stream.make(text).pipe(
              Stream.run(stdio[stream]({ endOnDone: false })),
              Effect.mapError(
                (error) =>
                  new Unwritable({
                    isClosed: isBrokenPipe(error),
                    reason: error.message,
                    stream,
                  }),
              ),
            ),
    });

    return Service.of({
      stderr: lane("stderr", stdio.stderrIsTerminal, chalkStderr),
      stdout: lane("stdout", stdio.stdoutIsTerminal, new Chalk()),
    });
  }),
);

/** What a test reads. `written` keeps the order across both streams. */
export interface Memory {
  readonly layer: Layer.Layer<Service>;
  readonly read: (stream: StreamName) => Effect.Effect<string>;
}

/** A terminal in memory. A stream without a width is a pipe. */
export const memory = (columns: Partial<Record<StreamName, number>> = {}): Memory => {
  const written = Ref.makeUnsafe<ReadonlyArray<readonly [StreamName, string]>>([]);
  const colors = new Chalk({ level: 0 });
  const lane = (stream: StreamName): Lane => ({
    columns: Effect.succeed(Option.fromUndefinedOr(columns[stream])),
    paint: (lines) => paint(lines, colors),
    write: (text) => Ref.update(written, (all) => [...all, [stream, text] as const]),
  });
  return {
    layer: Layer.succeed(Service, Service.of({ stderr: lane("stderr"), stdout: lane("stdout") })),
    read: (stream) =>
      Effect.map(Ref.get(written), (all) =>
        all.flatMap(([from, text]) => (from === stream ? [text] : [])).join(""),
      ),
  };
};

export const print = (lane: Lane, lines: ReadonlyArray<Line>) => lane.write(lane.paint(lines));

export * as Terminal from "./terminal.ts";

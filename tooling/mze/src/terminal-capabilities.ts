import { Context, Effect, Layer, Stdio } from "effect";

/** The renderer writes to stderr, so piping stdout must leave the display intact. */
export interface Interface {
  /** Whether the render stream is a terminal that can accept cursor control. */
  readonly isTerminal: Effect.Effect<boolean>;
  /** Width of the render stream, read fresh so a resize needs no signal handler. */
  readonly columns: Effect.Effect<number>;
}

export class Service extends Context.Service<Service, Interface>()(
  "@mze-store/tooling/TerminalCapabilities",
) {}

/** Width assumed when the stream reports none, matching the common terminal default. */
const FALLBACK_COLUMNS = 80;

/**
 * A usable width from whatever the stream reports.
 *
 * Some pseudo-terminals — `script`, parts of CI, some multiplexers — report a
 * width of `0` rather than omitting it. Taken literally that leaves no room for
 * any text, so every label truncates to nothing.
 */
export const resolveColumns = (reported: number | undefined): number =>
  reported !== undefined && reported > 0 ? reported : FALLBACK_COLUMNS;

export const layer = Layer.effect(
  Service,
  Effect.map(Stdio.Stdio, (stdio) =>
    Service.of({
      // Terminal.columns measures stdout. Read stderr again on each frame to follow resizes.
      columns: Effect.sync(() => resolveColumns(process.stderr.columns)),
      isTerminal: stdio.stderrIsTerminal,
    }),
  ),
);

export interface FixedOptions {
  readonly isTerminal: boolean;
  readonly columns?: number;
}

/** A deterministic terminal for tests. */
export const fixed = (options: FixedOptions) =>
  Layer.succeed(
    Service,
    Service.of({
      columns: Effect.succeed(resolveColumns(options.columns)),
      isTerminal: Effect.succeed(options.isTerminal),
    }),
  );

export * as TerminalCapabilities from "./terminal-capabilities.ts";

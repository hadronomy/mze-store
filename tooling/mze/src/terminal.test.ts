import { expect, it } from "@effect/vitest";
import { Effect, Layer, Option, PlatformError, Runtime, Sink, Stdio } from "effect";

import { Terminal } from "./terminal.ts";

it("keeps a width that a stream reports, and replaces one that has no room", () => {
  expect(Terminal.usableColumns(120)).toBe(120);
  // `script` and some CI pseudo-terminals answer 0 instead of omitting it.
  expect(Terminal.usableColumns(0)).toBe(80);
  expect(Terminal.usableColumns(undefined)).toBe(80);
});

it.effect("knows each stream by itself, so a redirected stdout keeps the rows on stderr", () =>
  Effect.gen(function* () {
    const terminal = yield* Terminal.Service;
    expect(Option.isSome(yield* terminal.stderr.columns)).toBe(true);
    expect(Option.isNone(yield* terminal.stdout.columns)).toBe(true);
  }).pipe(
    Effect.provide(
      Layer.provide(
        Terminal.layer,
        Stdio.layerTest({
          stderrIsTerminal: Effect.succeed(true),
          stdoutIsTerminal: Effect.succeed(false),
        }),
      ),
    ),
  ),
);

const failWith = (code: string) =>
  Effect.gen(function* () {
    const terminal = yield* Terminal.Service;
    return yield* Effect.flip(terminal.stdout.write("text"));
  }).pipe(
    Effect.provide(
      Layer.provide(
        Terminal.layer,
        Stdio.layerTest({
          stdout: () =>
            Sink.fail(
              PlatformError.systemError({
                _tag: "Unknown",
                cause: Object.assign(new Error(code), { code }),
                method: "stdout",
                module: "Stdio",
              }),
            ),
        }),
      ),
    ),
  );

it.effect("stops in silence when the reader leaves, and reports any other failure", () =>
  Effect.gen(function* () {
    const closed = yield* failWith("EPIPE");
    expect(Runtime.getErrorReported(closed)).toBe(false);
    expect(Runtime.getErrorExitCode(closed)).toBe(141);

    const full = yield* failWith("ENOSPC");
    expect(Runtime.getErrorReported(full)).toBe(true);
    expect(Runtime.getErrorExitCode(full)).toBe(1);
  }),
);

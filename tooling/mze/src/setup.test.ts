import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { Fakes } from "./fakes.ts";
import { Host } from "./host.ts";
import { Setup } from "./setup.ts";

// The type of `Setup.run` requires no terminal, so an agent can always call it.
it.effect("installs the Git hooks without a terminal", () => {
  const programs = Fakes.programs(() => "1.5.0\n");
  return Effect.gen(function* () {
    yield* Setup.run;
    expect((yield* programs.commands).at(-1)).toBe("vp hooks enable");
  }).pipe(
    Effect.provide(programs.layer),
    Effect.provideService(Host, { node: "26.15.1", platform: "linux" }),
  );
});

it.effect("changes nothing when a tool has the wrong version", () => {
  const programs = Fakes.programs(() => "1.5.0\n");
  return Effect.gen(function* () {
    expect(yield* Effect.flip(Setup.run)).toMatchObject({ _tag: "ToolMismatch", tool: "node" });
    expect(yield* programs.commands).toEqual([]);
  }).pipe(
    Effect.provide(programs.layer),
    Effect.provideService(Host, { node: "24.0.0", platform: "linux" }),
  );
});

import { expect, it } from "@effect/vitest";
import { Effect, Ref } from "effect";

import { ChildCommand } from "./child-command.ts";
import { Setup } from "./setup.ts";

const runSetup = (nodeVersion: string) =>
  Effect.gen(function* () {
    const ran = yield* Ref.make<ReadonlyArray<string>>([]);
    const error = yield* Setup.run({ cwd: "/repo", nodeVersion }).pipe(
      Effect.provideService(
        ChildCommand.Service,
        ChildCommand.Service.of({
          capture: () => Effect.succeed({ exitCode: 0, stderr: "", stdout: "1.5.0\n" }),
          run: (spec) =>
            Ref.update(ran, (all) => [...all, [spec.executable, ...spec.arguments].join(" ")]),
        }),
      ),
      Effect.as(undefined),
      Effect.catch(Effect.succeed),
    );
    return { error, ran: yield* Ref.get(ran) };
  });

// The type of `Setup.run` requires no terminal, so an agent can always call it.
it.effect("installs the Git hooks without a terminal", () =>
  Effect.gen(function* () {
    expect(yield* runSetup("26.15.1")).toEqual({ error: undefined, ran: ["vp hooks enable"] });
  }),
);

it.effect("changes nothing when a tool has the wrong version", () =>
  Effect.gen(function* () {
    const { error, ran } = yield* runSetup("24.0.0");
    expect(error).toMatchObject({ _tag: "ToolVersionMismatch", tool: "Node" });
    expect(ran).toEqual([]);
  }),
);

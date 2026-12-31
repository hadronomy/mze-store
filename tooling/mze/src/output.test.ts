import { expect, it } from "@effect/vitest";
import { Effect, Layer, Schema, Stdio } from "effect";

import { Output } from "./output.ts";
import { Plan } from "./plan.ts";
import { Terminal } from "./terminal.ts";
import { View } from "./view.ts";

const { Failed, Planned, Started } = Plan.Progress.cases;

const use = <A, E>(
  layer: Layer.Layer<Output.Service, never, Stdio.Stdio | Terminal.Service>,
  program: Effect.Effect<A, E, Output.Service>,
) =>
  Effect.gen(function* () {
    const memory = Terminal.memory();
    yield* program.pipe(
      Effect.provide(Layer.provide(layer, Layer.mergeAll(memory.layer, Stdio.layerTest({})))),
    );
    return { stderr: yield* memory.read("stderr"), stdout: yield* memory.read("stdout") };
  });

const emit = (...events: ReadonlyArray<Output.Event>) =>
  Output.Service.use((output) => Effect.forEach(events, output.emit, { concurrency: 1 }));

const child = (text: string, stream: Terminal.StreamName = "stdout") =>
  Output.Child.make({ program: "medusa", stream, text });

const answer = Output.Service.use((output) =>
  output.answer(
    View.outcome(
      View.make({
        groups: ["services"],
        items: () => [{ group: "services" as const, name: "redis", state: View.fact("port 1") }],
        noun: "service",
        result: Schema.Struct({ port: Schema.Int }),
      }),
      { port: 1 },
      0,
    ),
  ),
);

it.effect("keeps stdout for an answer, and says all else on stderr", () =>
  Effect.gen(function* () {
    const written = yield* use(
      Output.human,
      emit(
        Output.Started.make({ command: "services start" }),
        child("Container started\n"),
        Output.Note.make({ message: "Run `mze env`." }),
      ).pipe(Effect.andThen(answer), Effect.provideService(Output.HasAnswer, true)),
    );
    expect(written.stdout).toBe("ok    services  redis: port 1\nok    1 service\n");
    expect(written.stderr).toBe("→ services start\nContainer started\n· Run `mze env`.\n");
  }),
);

it.effect("passes child output through on its own stream", () =>
  Effect.gen(function* () {
    expect(yield* use(Output.human, emit(child("ready\n"), child("warn\n", "stderr")))).toEqual({
      stderr: "warn\n",
      stdout: "ready\n",
    });
  }),
);

it.effect("gives child output to the rows while a plan runs", () =>
  Effect.gen(function* () {
    const written = yield* use(
      Output.human,
      Effect.gen(function* () {
        const output = yield* Output.Service;
        yield* Effect.scoped(
          Effect.gen(function* () {
            const report = yield* output.progress({ verbose: false });
            yield* report(Planned.make({ phases: ["packages"] }));
            yield* report(Started.make({ phase: "packages" }));
            yield* output.emit(
              Output.Child.make({
                phase: "packages",
                program: "vp",
                stream: "stdout",
                text: "x\n",
              }),
            );
            yield* report(Failed.make({ elapsedMillis: 0, phase: "packages" }));
          }),
        );
        yield* output.emit(child("after\n"));
      }),
    );
    expect(written).toEqual({
      stderr: "  → packages\n  ✗ packages  0.0s\n\nx\n",
      stdout: "after\n",
    });
  }),
);

it.effect("writes each event as one versioned line, and a failure on stderr", () =>
  Effect.gen(function* () {
    const progress = Started.make({ phase: "packages" });
    const failure = Output.Failed.make({ exitCode: 17, help: [], reasons: ["service failed"] });
    const written = yield* use(Output.json, emit(Output.Phase.make({ progress }), failure));
    const line = (event: Output.Event) => ({ event, time: "1970-01-01T00:00:00.000Z", version: 4 });

    expect(JSON.parse(written.stdout)).toEqual(line(Output.Phase.make({ progress })));
    expect(JSON.parse(written.stderr)).toEqual(line(failure));
  }),
);

it.effect("writes an answer as one JSON value, with its events on stderr", () =>
  Effect.gen(function* () {
    const written = yield* use(
      Output.json,
      emit(child("Container started\n")).pipe(
        Effect.andThen(answer),
        Effect.provideService(Output.HasAnswer, true),
      ),
    );
    expect(written.stdout).toBe('{"port":1}\n');
    expect(JSON.parse(written.stderr)).toMatchObject({ event: { _tag: "Child" } });
  }),
);

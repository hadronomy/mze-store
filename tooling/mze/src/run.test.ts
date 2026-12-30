import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { DataLossNotAccepted } from "./database.ts";
import { Fakes } from "./fakes.ts";
import { Host } from "./host.ts";
import { Phase } from "./phase.ts";
import { Plan } from "./plan.ts";
import { Run } from "./run.ts";
import { Services } from "./services.ts";

it.effect("says when work starts and ends", () => {
  const output = Fakes.output();
  return Effect.gen(function* () {
    yield* Run.work("format", Effect.void);
    expect((yield* output.events).map(({ _tag }) => _tag)).toEqual(["Started", "Succeeded"]);
  }).pipe(Effect.provide(output.layer));
});

it.effect("shows one failure one time, with its own exit code", () => {
  const output = Fakes.output();
  return Effect.gen(function* () {
    const error = new DataLossNotAccepted();
    expect(yield* Effect.flip(Run.reported(Effect.fail(error)))).toBe(error);
    expect(yield* output.events).toEqual([
      {
        _tag: "Failed",
        exitCode: 2,
        help: ["Run `bun run mze db push --accept-data-loss`."],
        reasons: ["`db push` can delete data, so it needs your consent"],
      },
    ]);
  }).pipe(Effect.provide(output.layer));
});

it.effect("rejects Windows before it starts any work", () => {
  const output = Fakes.output();
  return Effect.gen(function* () {
    const error = yield* Effect.flip(Run.work("dev", Effect.die("work was not expected")));
    expect(error).toMatchObject({ _tag: "PlatformUnsupported", platform: "win32" });
    expect(yield* output.events).toEqual([]);
  }).pipe(
    Effect.provideService(Host, { node: "26.15.1", platform: "win32" }),
    Effect.provide(output.layer),
  );
});

it.effect("reports each phase between the start and the failure of its command", () => {
  const output = Fakes.output();
  const plan = Plan.empty.pipe(Plan.add(Phase.make("packages", Effect.fail("broken"))));
  return Effect.gen(function* () {
    expect(yield* Effect.flip(Run.plan("build", plan, { verbose: false }))).toBe("broken");
    const events = yield* output.events;
    expect(
      events.map((event) => (event._tag === "Phase" ? event.progress._tag : event._tag)),
    ).toEqual(["Started", "Planned", "Started", "Failed"]);
  }).pipe(Effect.provide(output.layer));
});

it.effect("fails an answer that has a fault, without a second report", () => {
  const output = Fakes.output();
  const broken = Effect.succeed([
    {
      condition: Services.Condition.cases.Unhealthy.make({ health: "starting" }),
      service: "redis",
    },
  ] as const);
  return Effect.gen(function* () {
    const error = yield* Effect.flip(Run.reported(Run.answer(Services.view, broken)));
    expect(error).toMatchObject({ _tag: "Rejected", faults: ["redis"] });
    expect(yield* output.events).toEqual([]);
  }).pipe(Effect.provide(output.layer));
});

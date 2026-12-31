import { expect, expectTypeOf, it } from "@effect/vitest";
import { Cause, Context, Deferred, Effect, Exit, Fiber, Option } from "effect";
import * as TestClock from "effect/testing/TestClock";

import { Phase } from "./phase.ts";

const record = (events: Phase.Progress[]) => (event: Phase.Progress) =>
  Effect.sync(() => {
    events.push(event);
  });

it("preserves the errors and services of dependencies, independent roots and the observer", () => {
  class Compiler extends Context.Service<Compiler, {}>()("Compiler") {}
  class Registry extends Context.Service<Registry, {}>()("Registry") {}
  class Log extends Context.Service<Log, {}>()("Log") {}
  const build = Phase.make("build", Compiler.pipe(Effect.andThen(Effect.fail("compile" as const))));
  const publish = Phase.make(
    "publish",
    Registry.pipe(Effect.andThen(Effect.fail("publish" as const))),
  ).pipe(Phase.after(build));
  const lint = Phase.make("lint", Effect.fail("lint" as const));
  const program = Phase.run(Phase.all(publish, lint), () =>
    Log.pipe(Effect.andThen(Effect.fail("write" as const))),
  );
  expectTypeOf(program).toEqualTypeOf<
    Effect.Effect<void, "compile" | "publish" | "lint" | "write", Compiler | Registry | Log>
  >();
});

it("rejects different phases that share an output name", () => {
  expect(() => Phase.all(Phase.make("x", Effect.void), Phase.make("x", Effect.void))).toThrow(
    'both named "x"',
  );
});

it("rejects cycles before a fiber can wait on itself", () => {
  const dependencies: Array<Phase.Node<never, never>> = [];
  const node = { ...Phase.make("build", Effect.void), dependencies };
  dependencies.push(node);
  expect(() => Phase.all(node)).toThrow('cycle at "build"');
});

it.effect("runs a shared dependency once per graph run and waits for its last event", () =>
  Effect.gen(function* () {
    const events: Phase.Progress[] = [];
    const packages = Phase.make("packages", Effect.void);
    const a = Phase.make("app", Effect.void).pipe(Phase.after(packages));
    const b = Phase.make("test", Effect.void).pipe(Phase.after(packages));
    const graph = Phase.all(a, b);
    const run = Phase.run(graph, record(events));
    yield* run;
    yield* run;
    expect(events).toHaveLength(14);
    for (const start of [0, 7]) {
      expect(events.slice(start, start + 3)).toEqual([
        Phase.Progress.Planned({ phases: ["packages", "app", "test"] }),
        Phase.Progress.Started({ phase: "packages" }),
        Phase.Progress.Succeeded({ phase: "packages", elapsedMillis: 0 }),
      ]);
    }
  }).pipe(Effect.provide(TestClock.layer())),
);

it.effect("stops admission before a blocked failure report and drains running siblings", () =>
  Effect.gen(function* () {
    const admitted = yield* Deferred.make<void>();
    const failed = yield* Deferred.make<void>();
    const skipped = yield* Deferred.make<void>();
    const events: Phase.Progress[] = [];
    const original = { _tag: "BuildFailed" };
    const sibling = Phase.make(
      "sibling",
      Deferred.succeed(admitted, undefined).pipe(Effect.andThen(Deferred.await(failed))),
    );
    const failure = Phase.make(
      "failure",
      Deferred.await(admitted).pipe(Effect.andThen(Effect.fail(original))),
    );
    const dependent = Phase.make("dependent", Effect.die("unexpected start")).pipe(
      Phase.after(sibling),
    );
    const result = yield* Phase.run(Phase.all(dependent, failure), (progress) =>
      Effect.gen(function* () {
        events.push(progress);
        if (progress._tag === "Failed") {
          yield* Deferred.succeed(failed, undefined);
          yield* Deferred.await(skipped);
        }
        if (progress._tag === "Skipped") yield* Deferred.succeed(skipped, undefined);
      }),
    ).pipe(Effect.flip);
    expect(result).toBe(original);
    expect(events).toContainEqual(Phase.Progress.Skipped({ phase: "dependent" }));
    expect(events).toContainEqual(expect.objectContaining({ _tag: "Succeeded", phase: "sibling" }));
  }),
);

it.effect("returns the first failure even when its report finishes last", () =>
  Effect.gen(function* () {
    const admitted = yield* Deferred.make<void>();
    const firstFailed = yield* Deferred.make<void>();
    const secondReported = yield* Deferred.make<void>();
    const first = Phase.make(
      "first",
      Deferred.await(admitted).pipe(Effect.andThen(Effect.fail("first"))),
    );
    const second = Phase.make(
      "second",
      Deferred.succeed(admitted, undefined).pipe(
        Effect.andThen(Deferred.await(firstFailed)),
        Effect.andThen(Effect.fail("second")),
      ),
    );
    const result = yield* Phase.run(Phase.all(first, second), (progress) =>
      Effect.gen(function* () {
        if (progress._tag !== "Failed") return;
        if (progress.phase === "first") {
          yield* Deferred.succeed(firstFailed, undefined);
          yield* Deferred.await(secondReported);
        } else {
          yield* Deferred.succeed(secondReported, undefined);
        }
      }),
    ).pipe(Effect.flip);
    expect(result).toBe("first");
  }),
);

it.effect("inherits the phase only inside its own work", () =>
  Effect.gen(function* () {
    const a = yield* Deferred.make<void>();
    const b = yield* Deferred.make<void>();
    const node = (name: string, mine: Deferred.Deferred<void>, other: Deferred.Deferred<void>) =>
      Phase.make(
        name,
        Effect.gen(function* () {
          yield* Deferred.succeed(mine, undefined);
          yield* Deferred.await(other);
          expect(yield* Phase.Current).toEqual(Option.some(name));
        }),
      );
    yield* Phase.run(Phase.all(node("a", a, b), node("b", b, a)), () => Effect.void);
    expect(yield* Phase.Current).toEqual(Option.none());
  }),
);

it.effect("times failed work and omits the duration on skipped phases", () =>
  Effect.gen(function* () {
    const events: Phase.Progress[] = [];
    const root = Phase.make(
      "build",
      Effect.sleep("1234 millis").pipe(Effect.andThen(Effect.fail("failed"))),
    );
    const child = Phase.make("deploy", Effect.die("unexpected start")).pipe(Phase.after(root));
    const fiber = yield* Phase.run(Phase.all(child), record(events)).pipe(
      Effect.flip,
      Effect.forkChild,
    );
    yield* TestClock.adjust("1234 millis");
    expect(yield* Fiber.join(fiber)).toBe("failed");
    expect(events).toEqual([
      Phase.Progress.Planned({ phases: ["build", "deploy"] }),
      Phase.Progress.Started({ phase: "build" }),
      Phase.Progress.Failed({ phase: "build", elapsedMillis: 1234 }),
      Phase.Progress.Skipped({ phase: "deploy" }),
    ]);
  }).pipe(Effect.provide(TestClock.layer())),
);

it.effect("propagates a defect without reporting a typed failure", () =>
  Effect.gen(function* () {
    const events: Phase.Progress[] = [];
    const result = yield* Phase.run(
      Phase.all(Phase.make("fail", Effect.die("bug"))),
      record(events),
    ).pipe(Effect.exit);
    expect(Exit.isFailure(result) && Cause.hasDies(result.cause)).toBe(true);
    expect(events.map((progress) => progress._tag)).toEqual(["Planned", "Started"]);
  }),
);

it.effect("interrupts active work and releases waiting phases on cancellation", () =>
  Effect.gen(function* () {
    const active = yield* Deferred.make<void>();
    const released = yield* Deferred.make<void>();
    const events: Phase.Progress[] = [];
    const root = Phase.make(
      "root",
      Deferred.succeed(active, undefined).pipe(
        Effect.andThen(Effect.never),
        Effect.ensuring(Deferred.succeed(released, undefined)),
      ),
    );
    const child = Phase.make("child", Effect.die("unexpected start")).pipe(Phase.after(root));
    const fiber = yield* Phase.run(Phase.all(child), record(events)).pipe(Effect.forkChild);
    yield* Deferred.await(active);
    yield* Fiber.interrupt(fiber);
    expect(yield* Deferred.isDone(released)).toBe(true);
    expect(events.map((progress) => progress._tag)).toEqual(["Planned", "Started"]);
  }),
);

it.effect("aborts pending dependents if the observer fails", () =>
  Effect.gen(function* () {
    const root = Phase.make("root", Effect.void);
    const child = Phase.make("child", Effect.die("unexpected start")).pipe(Phase.after(root));
    const error = yield* Phase.run(Phase.all(child), (progress) =>
      progress._tag === "Succeeded" ? Effect.fail("broken pipe") : Effect.void,
    ).pipe(Effect.flip);
    expect(error).toBe("broken pipe");
  }),
);

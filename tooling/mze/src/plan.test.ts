import { expect, expectTypeOf, it } from "@effect/vitest";
import { Cause, Context, Deferred, Effect, Exit, Fiber, Option } from "effect";
import * as TestClock from "effect/testing/TestClock";

import { Phase } from "./phase.ts";
import { Plan } from "./plan.ts";

const { Failed, Planned, Skipped, Started, Succeeded } = Plan.Progress.cases;

const record = (events: Array<Plan.Progress>) => (event: Plan.Progress) =>
  Effect.sync(() => void events.push(event));

const tags = (events: ReadonlyArray<Plan.Progress>) => events.map(({ _tag }) => _tag);

it("collects the names, errors and services of its phases", () => {
  class Compiler extends Context.Service<Compiler, { readonly compile: void }>()("Compiler") {}
  class Registry extends Context.Service<Registry, { readonly publish: void }>()("Registry") {}
  class Log extends Context.Service<Log, { readonly write: void }>()("Log") {}
  const build = Phase.make("build", Compiler.pipe(Effect.andThen(Effect.fail("compile" as const))));
  const publish = Phase.make(
    "publish",
    Registry.pipe(Effect.andThen(Effect.fail("publish" as const))),
  ).pipe(Phase.after(build));
  const plan = Plan.empty.pipe(Plan.add(build), Plan.add(publish));
  const program = Plan.run(plan, () => Log.pipe(Effect.andThen(Effect.fail("write" as const))));

  expectTypeOf(plan.phases[0]!.name).toEqualTypeOf<"build" | "publish">();
  expectTypeOf(program).toEqualTypeOf<
    Effect.Effect<void, "compile" | "publish" | "write", Compiler | Registry | Log>
  >();
});

it("does not compile with a repeated name or without a needed phase", () => {
  const packages = Phase.make("packages", Effect.void);
  const apps = Phase.make("apps", Effect.void).pipe(Phase.after(packages));

  const refused = () => {
    // @ts-expect-error This name is taken: "packages"
    Plan.empty.pipe(Plan.add(packages), Plan.add(Phase.make("packages", Effect.void)));
    // @ts-expect-error Add this phase first: "packages"
    Plan.empty.pipe(Plan.add(apps), Plan.add(packages));
    // @ts-expect-error A cycle reads a const before it exists.
    const a = Phase.make("a", Effect.void).pipe(Phase.after(b));
    // @ts-expect-error The other end of the cycle.
    const b = Phase.make("b", Effect.void).pipe(Phase.after(a));
  };
  expect(refused).toBeTypeOf("function");
});

it("rejects a needed phase that only shares its name with one in the plan", () => {
  const other = Phase.make("packages", Effect.void);
  const apps = Phase.make("apps", Effect.void).pipe(Phase.after(other));
  const plan = Plan.empty.pipe(Plan.add(Phase.make("packages", Effect.void)));
  expect(() => plan.pipe(Plan.add(apps))).toThrow('"apps" needs another "packages"');
});

it.effect("runs a shared dependency once and waits for its last event", () =>
  Effect.gen(function* () {
    const events: Array<Plan.Progress> = [];
    const packages = Phase.make("packages", Effect.void);
    const plan = Plan.empty.pipe(
      Plan.add(packages),
      Plan.add(Phase.make("app", Effect.void).pipe(Phase.after(packages))),
      Plan.add(Phase.make("test", Effect.void).pipe(Phase.after(packages))),
    );
    const run = Plan.run(plan, record(events));
    // A plan is a value, so a second run starts from nothing.
    yield* run;
    yield* run;
    expect(events).toHaveLength(14);
    for (const start of [0, 7]) {
      expect(events.slice(start, start + 3)).toEqual([
        Planned.make({ phases: ["packages", "app", "test"] }),
        Started.make({ phase: "packages" }),
        Succeeded.make({ elapsedMillis: 0, phase: "packages" }),
      ]);
    }
  }).pipe(Effect.provide(TestClock.layer())),
);

it.effect("stops admission before a blocked failure report and drains running siblings", () =>
  Effect.gen(function* () {
    const admitted = yield* Deferred.make<void>();
    const failed = yield* Deferred.make<void>();
    const skipped = yield* Deferred.make<void>();
    const events: Array<Plan.Progress> = [];
    const original = { _tag: "BuildFailed" };
    const sibling = Phase.make(
      "sibling",
      Deferred.succeed(admitted, undefined).pipe(Effect.andThen(Deferred.await(failed))),
    );
    const plan = Plan.empty.pipe(
      Plan.add(sibling),
      Plan.add(
        Phase.make("failure", Deferred.await(admitted).pipe(Effect.andThen(Effect.fail(original)))),
      ),
      Plan.add(Phase.make("dependent", Effect.die("unexpected start")).pipe(Phase.after(sibling))),
    );
    const result = yield* Plan.run(plan, (progress) =>
      Effect.gen(function* () {
        events.push(progress);
        if (progress._tag === "Failed") {
          yield* Deferred.succeed(failed, undefined);
          yield* Deferred.await(skipped);
        }
        if (progress._tag === "Skipped") {
          yield* Deferred.succeed(skipped, undefined);
        }
      }),
    ).pipe(Effect.flip);
    expect(result).toBe(original);
    expect(events).toContainEqual(Skipped.make({ phase: "dependent" }));
    expect(events).toContainEqual(expect.objectContaining({ _tag: "Succeeded", phase: "sibling" }));
  }),
);

it.effect("returns the first failure even when its report finishes last", () =>
  Effect.gen(function* () {
    const admitted = yield* Deferred.make<void>();
    const firstFailed = yield* Deferred.make<void>();
    const secondReported = yield* Deferred.make<void>();
    const plan = Plan.empty.pipe(
      Plan.add(
        Phase.make("first", Deferred.await(admitted).pipe(Effect.andThen(Effect.fail("first")))),
      ),
      Plan.add(
        Phase.make(
          "second",
          Deferred.succeed(admitted, undefined).pipe(
            Effect.andThen(Deferred.await(firstFailed)),
            Effect.andThen(Effect.fail("second")),
          ),
        ),
      ),
    );
    const result = yield* Plan.run(plan, (progress) =>
      Effect.gen(function* () {
        if (progress._tag !== "Failed") {
          return;
        }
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
    const phase = <const Name extends string>(
      name: Name,
      mine: Deferred.Deferred<void>,
      other: Deferred.Deferred<void>,
    ) =>
      Phase.make(
        name,
        Effect.gen(function* () {
          yield* Deferred.succeed(mine, undefined);
          yield* Deferred.await(other);
          expect(yield* Phase.Current).toEqual(Option.some(name));
        }),
      );
    const plan = Plan.empty.pipe(Plan.add(phase("a", a, b)), Plan.add(phase("b", b, a)));
    yield* Plan.run(plan, () => Effect.void);
    expect(yield* Phase.Current).toEqual(Option.none());
  }),
);

it.effect("times failed work and omits the duration on skipped phases", () =>
  Effect.gen(function* () {
    const events: Array<Plan.Progress> = [];
    const build = Phase.make(
      "build",
      Effect.sleep("1234 millis").pipe(Effect.andThen(Effect.fail("failed"))),
    );
    const deploy = Phase.make("deploy", Effect.die("unexpected start")).pipe(Phase.after(build));
    const fiber = yield* Plan.run(
      Plan.empty.pipe(Plan.add(build), Plan.add(deploy)),
      record(events),
    ).pipe(Effect.flip, Effect.forkChild);
    yield* TestClock.adjust("1234 millis");
    expect(yield* Fiber.join(fiber)).toBe("failed");
    expect(events).toEqual([
      Planned.make({ phases: ["build", "deploy"] }),
      Started.make({ phase: "build" }),
      Failed.make({ elapsedMillis: 1234, phase: "build" }),
      Skipped.make({ phase: "deploy" }),
    ]);
  }).pipe(Effect.provide(TestClock.layer())),
);

it.effect("propagates a defect without reporting a typed failure", () =>
  Effect.gen(function* () {
    const events: Array<Plan.Progress> = [];
    const plan = Plan.empty.pipe(Plan.add(Phase.make("fail", Effect.die("bug"))));
    const result = yield* Plan.run(plan, record(events)).pipe(Effect.exit);
    expect(Exit.isFailure(result) && Cause.hasDies(result.cause)).toBe(true);
    expect(tags(events)).toEqual(["Planned", "Started"]);
  }),
);

it.effect("interrupts active work and releases waiting phases on cancellation", () =>
  Effect.gen(function* () {
    const active = yield* Deferred.make<void>();
    const released = yield* Deferred.make<void>();
    const events: Array<Plan.Progress> = [];
    const root = Phase.make(
      "root",
      Deferred.succeed(active, undefined).pipe(
        Effect.andThen(Effect.never),
        Effect.ensuring(Deferred.succeed(released, undefined)),
      ),
    );
    const child = Phase.make("child", Effect.die("unexpected start")).pipe(Phase.after(root));
    const fiber = yield* Plan.run(
      Plan.empty.pipe(Plan.add(root), Plan.add(child)),
      record(events),
    ).pipe(Effect.forkChild);
    yield* Deferred.await(active);
    yield* Fiber.interrupt(fiber);
    expect(yield* Deferred.isDone(released)).toBe(true);
    expect(tags(events)).toEqual(["Planned", "Started"]);
  }),
);

it.effect("aborts pending dependents if the observer fails", () =>
  Effect.gen(function* () {
    const root = Phase.make("root", Effect.void);
    const child = Phase.make("child", Effect.die("unexpected start")).pipe(Phase.after(root));
    const error = yield* Plan.run(Plan.empty.pipe(Plan.add(root), Plan.add(child)), (progress) =>
      progress._tag === "Succeeded" ? Effect.fail("broken pipe") : Effect.void,
    ).pipe(Effect.flip);
    expect(error).toBe("broken pipe");
  }),
);

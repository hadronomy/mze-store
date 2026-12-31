# Phase API design

[ADR-0032](../adr/0032-mze-commands-are-values-with-one-output.md) keeps this scheduler and
replaces `Phase.all` with a plan that the compiler checks.

The selected direction is direct Effect composition. This revision gives the scheduler the only operation that runs a graph. A command supplies one observer. The caller cannot independently start, skip or complete a phase.

## Call site

```ts
const packages = Phase.make("packages", buildPackages);
const apps = Phase.make("apps", buildApps).pipe(Phase.after(packages));
const plan = Phase.all(oxlintPlugin, apps);
const command = Phase.run(plan, report);
```

The example assumes that the two build effects, the plugin node and the observer are in scope. The graph discovers `packages` through `apps`. It can start the plugin and packages together. A graph can run more than once. Each run owns fresh completion signals.

The previous prototype gave callers a handle with `run` and `skip`. That let a caller create two handles for the same node. The new API visits a shared dependency once in `Phase.all`. It rejects conflicting names and cycles before execution. Use the constructor to build graphs. TypeScript's structural types alone cannot prevent a caller from assembling a malformed object.

## Where each decision lives

| Module              | Responsibility                                                                                           | Design precedent                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Phase               | Describe work as pipeable values. Infer errors and services from all reachable nodes.                    | [Effect Layer.mergeAll](https://github.com/Effect-TS/effect/blob/7c0143158d8ec06cb5bd4b5cc354a71400a803a8/packages/effect/src/Layer.ts#L1299-L1305) collects types from every argument.                                                                                                                                                                                              |
| Phase.Progress      | Represent five observable facts with `Data.TaggedEnum`. Only completed work carries a measured duration. | [OpenCode SessionRunner](https://github.com/anomalyco/opencode/blob/9a16cb39c2575b981fc0405489862e27505d5e47/packages/core/src/session/runner/index.ts#L21-L35) keeps its internal result type and constructors together.                                                                                                                                                            |
| Phase.run           | Allocate one completion signal per node. Store the first error in a separate `Deferred`.                 | [Effect Deferred](https://github.com/Effect-TS/effect/blob/7c0143158d8ec06cb5bd4b5cc354a71400a803a8/packages/effect/src/Deferred.ts#L368-L403) completes once. [OpenCode CodeModeJob](https://github.com/anomalyco/opencode/blob/9a16cb39c2575b981fc0405489862e27505d5e47/packages/core/src/codemode/job.ts#L243-L269) uses completion status to decide whether to publish progress. |
| Tasks               | Connect the observer to the optional renderer and required output writer.                                | [OpenCode session execution](https://github.com/anomalyco/opencode/blob/9a16cb39c2575b981fc0405489862e27505d5e47/packages/core/src/session/execution.ts#L221-L250) binds services and handles the runner's result at the point of use.                                                                                                                                               |
| ChildCommand        | Read `Phase.Current` from the executing fiber. Concurrent phases keep their own names.                   | The reference lives with the phase that supplies it. That leaves Phase with only Effect imports.                                                                                                                                                                                                                                                                                     |
| Renderer and Output | Consume the same progress value. Each adapter maps it to its own format.                                 | The terminal keeps its cursor and cleanup logic. The NDJSON writer owns the v3 wire types.                                                                                                                                                                                                                                                                                           |

The graph has no long-lived resources. A plain function takes the observer. The existing services still own child processes and terminal resources. Adding another service, actor or event queue puts another lifetime between the work and its report.

## The type contract

```ts
export const run = Effect.fn("Phase.run")(function* <E, R, E2, R2>(
  graph: Graph<E, R>,
  report: (progress: Progress) => Effect.Effect<void, E2, R2>,
): Effect.fn.Return<void, E | E2, R | R2> {
  // ...
});
```

The type test composes a compiler, registry, lint step and log writer. It asserts this exact result.

```ts
type Inferred = Effect.Effect<
  void,
  "compile" | "publish" | "lint" | "write",
  Compiler | Registry | Log
>;
```

A dependency contributes both its errors and required services, even when the caller passes only its dependent to `Phase.all`. The output writer's error stays visible to the command. The first prototype treated that error as a defect. The revised command propagates it to the CLI's error handler. Terminal rendering remains best effort.

## Failure and timing

```ts
const measured = node.effect.pipe(
  Effect.provideService(Current, Option.some(phase)),
  Effect.tapError((error) => Deferred.fail(failure, error)),
  Effect.result,
  Effect.timed,
);
```

The scheduler reads the duration and result from `measured`. The failure signal stops new work before a slow observer can delay the decision. A second failure cannot overwrite the first. Each node releases dependents after its last report. Already admitted siblings can finish. A defect, an interruption or an observer failure stops the graph immediately.

`Effect.timed` reads a monotonic clock. The timer covers work and the failure hook. It excludes dependency waits and progress writes. The renderer and NDJSON writer use the same duration. NDJSON starts still carry zero and skips omit elapsed time.

## Verification

I tested the patch on an isolated copy of revision `75d36c7` and in the project worktree. The repository check, build and lint commands passed in the worktree. See [ADR-0030](../adr/0030-phase-progress-follows-the-work.md). A repeat check exposed a race between type-aware lint and Medusa declaration generation. The [regression test](../../tooling/mze/src/tasks.test.ts) requires lint to wait for the application type checks. After the fix, the package and tooling suite passed 224 tests in 44 files, including 84 command tests.

The 11 new phase tests also passed separately with Effect 4.2.3, TypeScript 7.1.2, Vite+ 1.12.0 and Vitest 5.1.2. This was a phase-only compiler and runtime trial. Medusa and database integration tests remain separate prerequisites for the root compiler upgrade.

The CLI reported six phases and attributed all child chunks in the successful runs. A direct Node invocation lacked `vp` on its path. It exited with 127, reported three failures and skipped three dependents. Both runs emitted NDJSON v3. Knip reported unrelated unused entries outside `mze`.

## Earlier experiments

The following examples explain the alternatives considered before the scheduler owned execution. The names and signatures below belong to those experiments.

### First observer prototype

The original reporter let a caller announce success before work started. The prototypes give each scheduled node two operations. The caller cannot send a completion event.

The original call was `node.effect.pipe(Effect.tapError(stop), phase.run)`.

The scheduler keeps its existing dependency graph. Its first stored failure also tells it to stop admitting work. `stop` runs before an output write can block. An admitted sibling can still finish.

For work of type `Effect<42, BuildFailed, Tool>`, TypeScript infers `Effect<Result<42, BuildFailed>, never, Tool>`. The scheduler can inspect the original typed failure. The caller still needs to provide `Tool`. A defect or interruption remains a defect or interruption.

### What the reference code does

- [OpenCode's run coordinator](https://github.com/anomalyco/opencode/blob/9a16cb39c2575b981fc0405489862e27505d5e47/packages/core/src/session/run-coordinator.ts#L184-L216) runs settlement hooks from the execution's exit. [Its job service](https://github.com/anomalyco/opencode/blob/9a16cb39c2575b981fc0405489862e27505d5e47/packages/core/src/job.ts#L457-L472) checks and records a change together, then sends a notification. In mze, a node owns its own progress. Other nodes do not need a shared map of reporter instances.
- [OpenCode's automation lifecycle](https://github.com/anomalyco/opencode/blob/9a16cb39c2575b981fc0405489862e27505d5e47/packages/core/src/automation/lifecycle.ts#L326-L380) separates the decision to start work from settlement. Its stored schedule needs a run identity because later edits can invalidate an old completion. An mze phase lives for one graph run.
- [Effect's FiberSet](https://github.com/Effect-TS/effect/blob/7c0143158d8ec06cb5bd4b5cc354a71400a803a8/packages/effect/src/FiberSet.ts#L61-L72) keeps its backing set only in the open state. Here, only completed work carries a duration. [Effect's shard release](https://github.com/Effect-TS/effect/blob/7c0143158d8ec06cb5bd4b5cc354a71400a803a8/packages/effect/src/cluster/Sharding.ts#L506-L521) composes timing around the work. [Effect.timed](https://github.com/Effect-TS/effect/blob/7c0143158d8ec06cb5bd4b5cc354a71400a803a8/packages/effect/src/internal/effect.ts#L4079-L4085) uses a monotonic clock.

These are design precedents. The examples below are proposals for mze.

### Shared example

In these examples, `shared.ts` defines the progress values and the two operations. Keep only the selected implementation in the project. Expose `run` and `skip` to the scheduler. Keep constructors and machine events private to reporting.

```ts
import { Data, Duration, Effect, Result } from "effect";

export type Progress = Data.TaggedEnum<{
  Started: {};
  Skipped: {};
  Succeeded: { readonly elapsedMillis: number };
  Failed: { readonly elapsedMillis: number };
}>;
export const Progress = Data.taggedEnum<Progress>();

export type Event = Progress["_tag"];
export type Report = (progress: Progress) => Effect.Effect<void>;

export const observe = (report: Report) => {
  const run = Effect.fn("Phase.runNode")(function* <A, E, R>(work: Effect.Effect<A, E, R>) {
    yield* report(Progress.Started());
    const [elapsed, result] = yield* work.pipe(Effect.result, Effect.timed);
    const elapsedMillis = Math.round(Duration.toMillis(elapsed));
    yield* report(
      Result.isFailure(result)
        ? Progress.Failed({ elapsedMillis })
        : Progress.Succeeded({ elapsedMillis }),
    );
    return result;
  });
  const skip = Effect.suspend(() => report(Progress.Skipped()));
  return { run, skip };
};
```

The order of the two operators matters. `Effect.result` turns a typed failure into a value, so `Effect.timed` measures failed commands too. The duration excludes the initial output write and includes the scheduler's failure hook. The existing renderer measures its own row time. The NDJSON adapter keeps zero for the start and omits the duration on a skip.

### A. Direct Effect composition

Only one call can claim a phase. A claim belongs to one scheduled node. Allocate the observer once in that node's fiber. Creating a second observer for the same name creates an independent claim. The graph already rejects two different nodes with the same name.

```ts
import { Effect, Ref } from "effect";
import { observe, type Report } from "./shared.ts";

export const make = Effect.fn("Phase.observe")(function* (name: string, report: Report) {
  const claimed = yield* Ref.make(false);
  const claim = Ref.getAndSet(claimed, true).pipe(
    Effect.flatMap((taken) =>
      taken ? Effect.die(new Error(`Phase "${name}" was already claimed`)) : Effect.void,
    ),
  );

  return observe((progress) => {
    if (progress._tag === "Started" || progress._tag === "Skipped") {
      return claim.pipe(Effect.andThen(() => report(progress)));
    }
    return report(progress);
  });
});
```

The atomic operation protects against two callers using the same handle. TypeScript cannot consume an object reference after one use. The private observer derives completion from the result, so no additional state needs to remember that a phase is running.

### B. Effect Machine 0.48.0

Use [Effect Machine](https://effect-machine.typeonce.dev/changelog/) when the explicit graph earns its place in code review. Each event produces a plan. The phase keeps the new snapshot only if the transition changes the state and reaches the requested destination. A synchronized reference protects the whole update.

```ts
import { Machine } from "@typeonce/effect-machine";
import { Effect, SynchronizedRef } from "effect";
import { observe, type Report, type Event } from "./shared.ts";

const root = Machine.state({
  states: { Queued: {}, Running: {}, Skipped: {}, Succeeded: {}, Failed: {} },
});
const events = Machine.events({ Started: {}, Skipped: {}, Succeeded: {}, Failed: {} });
const machine = Machine.make({ root, events }).handle({
  initial: { target: "Queued" },
  states: {
    Queued: { on: { Started: { target: "Running" }, Skipped: { target: "Skipped" } } },
    Running: { on: { Succeeded: { target: "Succeeded" }, Failed: { target: "Failed" } } },
    Skipped: {},
    Succeeded: {},
    Failed: {},
  },
});

export const open = (name: string) =>
  Effect.gen(function* () {
    const initial = yield* Machine.planInitial(machine);
    const state = yield* SynchronizedRef.make(initial.state);
    return (event: Event) =>
      SynchronizedRef.updateEffect(state, (current) =>
        Effect.gen(function* () {
          const { next } = yield* Machine.plan(machine, current, events[event]());
          const expected = event === "Started" ? "Running" : event;
          if (next.state.path === current.state.path || next.state.path !== expected)
            return yield* Effect.die(new Error(`${name}: ${event} during ${current.state.path}`));
          return next;
        }),
      ).pipe(Effect.orDie);
  });

export const make = Effect.fn("Phase.observe")(function* (name: string, report: Report) {
  const send = yield* open(name);
  return observe((progress) => send(progress._tag).pipe(Effect.andThen(() => report(progress))));
});
```

This model has no actor, timers or invoked work. A plan alone does not execute those effects. Revisit the host if the machine takes responsibility for them.

### C. XState 6.0.0-beta.16 with @xstate/effect 1.0.0-beta.7

The [Effect adapter](https://www.npmjs.com/package/@xstate/effect/v/1.0.0-beta.7) creates an actor in an Effect scope. Wrap the graph run with `Effect.scoped` so the actors stop with it. The actor owns its mailbox. In this example the scheduler still owns the work.

```ts
import { createEffectActor, sendAndAwait, setupEffect } from "@xstate/effect";
import { Effect, Schema, Semaphore } from "effect";
import { observe, type Report, type Event } from "./shared.ts";

const empty = Schema.Struct({});
const machine = setupEffect({
  schemas: { events: { Started: empty, Skipped: empty, Succeeded: empty, Failed: empty } },
}).createMachine({
  initial: "Queued",
  states: {
    Queued: { on: { Started: { target: "Running" }, Skipped: { target: "Skipped" } } },
    Running: { on: { Succeeded: { target: "Succeeded" }, Failed: { target: "Failed" } } },
    Skipped: { type: "final" },
    Succeeded: { type: "final" },
    Failed: { type: "final" },
  },
});

export const open = (name: string) =>
  Effect.gen(function* () {
    const actor = yield* createEffectActor(machine);
    const lock = yield* Semaphore.make(1);
    return (event: Event) =>
      Effect.gen(function* () {
        const before = actor.getSnapshot();
        const after = yield* sendAndAwait(actor, { type: event });
        const expected = event === "Started" ? "Running" : event;
        if (after.value === before.value || !after.matches(expected))
          return yield* Effect.die(new Error(`${name}: ${event} during ${before.value}`));
      }).pipe(lock.withPermit, Effect.orDie);
  });

export const make = Effect.fn("Phase.observe")(function* (name: string, report: Report) {
  const send = yield* open(name);
  return observe((progress) => send(progress._tag).pipe(Effect.andThen(() => report(progress))));
});
```

An ignored event can return the unchanged snapshot. With two simultaneous starts, each caller can read Queued and receive Running. The mailbox orders the sends. It cannot order the caller's separate snapshot read. I reproduced this race and put both operations under the same permit. Each phase has its own permit. This check assumes this adapter is the only sender and the machine has no autonomous transitions.

### Evidence and limits

- I compiled the three examples with TypeScript 7.1.2 in strict mode against Effect 4.2.3. All expose the same operations. Only C requires an actor scope at creation.
- The type tests rejected a direct finish, a finish handle from a skip, an elapsed time on the skipped constructor, a missing success duration, an unprovided service and an incomplete progress match.
- Each prototype passed trials for success, original error identity, skip, duplicate use, defects and interruption. In 100 concurrent double starts per prototype, exactly one call ran the work each time. This tests the same phase handle.
- I ran all 20 state and event pairs against B and C. Each accepted four and rejected 16. A exposes no arbitrary send operation. Its tests exercise its public operations.
- I integrated A with an isolated copy of the current scheduler, output and renderer. All 72 existing command tests passed. A new test blocked the failure report until the scheduler skipped a dependent phase. A sibling still finished. The original error reached the caller. The package type check passed.
- These examples preserve the current cancellation policy. If the work dies or is interrupted, the observer sends no false success or typed failure. The renderer still owns cleanup. The scope closes XState actors. Output failures remain defects. The tests did not simulate cancellation in the middle of an output write.

The earlier [upgrade experiments](toolchain-upgrade-plan.md) tested the machine libraries with the existing reporter API. The new comparison changes that API. The complete scheduler trial here covered A only.

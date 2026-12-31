import { Deferred, Duration, Effect, Option, Pipeable, Result, Schema } from "effect";

import { Phase } from "./phase.ts";

/**
 * Phases that run together, in the order of their rows on the screen.
 *
 * ```ts
 * const build = Plan.empty.pipe(Plan.add(packages), Plan.add(apps));
 * ```
 */
export interface Plan<out Names extends string, out E, out R> extends Pipeable.Pipeable {
  readonly phases: ReadonlyArray<Phase.Phase<Names, string, E, R>>;
}

/** Why the compiler refuses a phase. The property name is the message in the editor. */
type Refusal<Names extends string, Name extends string, Needs extends string> = Name extends Names
  ? { readonly "This name is taken": Name }
  : [Exclude<Needs, Names>] extends [never]
    ? unknown
    : { readonly "Add this phase first": Exclude<Needs, Names> };

export const empty: Plan<never, never, never> = { phases: [], ...Pipeable.Prototype };

/** Adds one phase. Its name must be new, and the phases that it needs must be in the plan. */
export const add =
  <Name extends string, Needs extends string, E2, R2>(phase: Phase.Phase<Name, Needs, E2, R2>) =>
  <Names extends string, E, R>(
    self: Plan<Names, E, R> & Refusal<Names, Name, Needs>,
  ): Plan<Names | Name, E | E2, R | R2> => {
    const known: ReadonlyArray<Phase.Any> = self.phases;
    const foreign = phase.needs.find((need) => !known.includes(need));
    // The type compares names, so it accepts a different phase with the same name.
    if (foreign !== undefined) {
      throw new Error(
        `Plan.add: "${phase.name}" needs another "${foreign.name}" than this plan has`,
      );
    }
    return { ...self, phases: [...self.phases, phase] };
  };

/** What the scheduler announces. The NDJSON stream carries the same value. */
export const Progress = Schema.TaggedUnion({
  Planned: { phases: Schema.Array(Schema.String) },
  Started: { phase: Schema.String },
  Skipped: { phase: Schema.String },
  Succeeded: { phase: Schema.String, elapsedMillis: Schema.Finite },
  Failed: { phase: Schema.String, elapsedMillis: Schema.Finite },
});
export type Progress = typeof Progress.Type;

/**
 * Runs each phase as soon as the phases that it needs have ended.
 *
 * The first typed failure stops new work. Admitted siblings finish before
 * the caller receives the original error. A broken observer aborts the run.
 */
export const run = Effect.fn("Plan.run")(function* <E, R, E2, R2>(
  plan: Plan<string, E, R>,
  report: (progress: Progress) => Effect.Effect<void, E2, R2>,
): Effect.fn.Return<void, E | E2, R | R2> {
  const { Failed, Planned, Skipped, Started, Succeeded } = Progress.cases;
  yield* report(Planned.make({ phases: plan.phases.map(({ name }) => name) }));
  // A single assignment records the first error and closes admission for the plan.
  const failure = yield* Deferred.make<never, E>();
  const ended = new Map(plan.phases.map(({ name }) => [name, Deferred.makeUnsafe<void>()]));

  const runPhase = Effect.fn("Plan.runPhase")(function* ({
    name: phase,
    needs,
    work,
  }: Phase.Phase<string, string, E, R>) {
    yield* Effect.annotateCurrentSpan("phase", phase);
    for (const { name } of needs) {
      const gate = ended.get(name);
      if (gate !== undefined) {
        yield* Deferred.await(gate);
      }
    }

    if (yield* Deferred.isDone(failure)) {
      yield* report(Skipped.make({ phase }));
    } else {
      yield* report(Started.make({ phase }));
      // Stop admission before a slow reporter can let another phase start.
      const [elapsed, result] = yield* work.pipe(
        Effect.provideService(Phase.Current, Option.some(phase)),
        Effect.tapError((error) => Deferred.fail(failure, error)),
        Effect.result,
        Effect.timed,
      );
      const elapsedMillis = Math.round(Duration.toMillis(elapsed));
      yield* report(
        Result.isFailure(result)
          ? Failed.make({ phase, elapsedMillis })
          : Succeeded.make({ phase, elapsedMillis }),
      );
    }

    // A dependent's first event must follow its dependency's final event.
    const gate = ended.get(phase);
    if (gate !== undefined) {
      yield* Deferred.succeed(gate, undefined);
    }
  });

  yield* Effect.forEach(plan.phases, runPhase, { concurrency: "unbounded", discard: true });
  if (yield* Deferred.isDone(failure)) {
    return yield* Deferred.await(failure);
  }
});

export * as Plan from "./plan.ts";

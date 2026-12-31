import { Cause, Duration, Effect, Runtime } from "effect";

import { checkPlatform } from "./host.ts";
import { Output } from "./output.ts";
import { Plan } from "./plan.ts";
import { Problem } from "./problem.ts";
import { View } from "./view.ts";

const millisOf = (duration: Duration.Duration) => Math.round(Duration.toMillis(duration));

/** A command that does something. It says when it starts and ends, and its programs show their output. */
export const work = <A, E, R>(command: string, effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const output = yield* Output.Service;
    yield* checkPlatform;
    yield* output.emit(Output.Started.make({ command }));
    const [elapsed] = yield* Effect.timed(effect);
    yield* output.emit(Output.Succeeded.make({ command, elapsedMillis: millisOf(elapsed) }));
  });

/** A command that runs a plan, with one row for each phase. */
export const plan = <E, R>(
  command: string,
  self: Plan.Plan<string, E, R>,
  options: { readonly verbose: boolean },
) =>
  work(
    command,
    Effect.gen(function* () {
      const output = yield* Output.Service;
      yield* Plan.run(self, yield* output.progress(options));
    }).pipe(Effect.scoped),
  );

/** A command that gives an answer. It fails when the answer has a fault. */
export const answer = <A, I, Group extends string, E, R>(
  view: View.View<A, I, Group>,
  effect: Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const output = yield* Output.Service;
    const [elapsed, result] = yield* effect.pipe(
      Effect.provideService(Output.HasAnswer, true),
      Effect.timed,
    );
    const outcome = View.outcome(view, result, millisOf(elapsed));
    yield* output.answer(outcome);
    yield* outcome.verdict;
  });

/** Shows each failure one time. The error itself continues, and gives the process its exit code. */
export const reported = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  Effect.tapCause(
    self,
    Effect.fnUntraced(function* (cause) {
      const problems = Problem.all(cause);
      if (problems.length === 0) {
        return;
      }
      const output = yield* Output.Service;
      const exitCode = Runtime.getErrorExitCode(Cause.squash(cause));
      // Without a reader there is nobody to tell.
      yield* Effect.ignore(output.emit(Output.failed(exitCode, problems)));
    }),
  );

export * as Run from "./run.ts";

import { Context, DateTime, Effect, Layer, Option, Ref, Schema, Stdio } from "effect";
import type { Scope } from "effect";

import { Plan } from "./plan.ts";
import type { Problem } from "./problem.ts";
import { Rows } from "./rows.ts";
import { Terminal } from "./terminal.ts";
import { elapsed, hint, line, ok, prose, quiet, strong, Text } from "./text.ts";
import type { Line } from "./text.ts";
import { View } from "./view.ts";

/** What happens while a command works. */
export const Event = Schema.TaggedUnion({
  Started: { command: Schema.String },
  Phase: { progress: Plan.Progress },
  Child: {
    program: Schema.String,
    phase: Schema.optionalKey(Schema.String),
    stream: Schema.Literals(["stderr", "stdout"]),
    text: Schema.String,
  },
  Note: { message: Schema.String },
  Succeeded: { command: Schema.String, elapsedMillis: Schema.Finite },
  Failed: {
    exitCode: Schema.Int,
    reasons: Schema.Array(Schema.String),
    help: Schema.Array(Schema.String),
  },
});
export type Event = typeof Event.Type;
export const { Child, Failed, Note, Phase, Started, Succeeded } = Event.cases;

/** One line of the NDJSON stream. */
export const Envelope = Schema.Struct({
  version: Schema.Literal(4),
  time: Schema.String,
  event: Event,
});
const encode = Schema.encodeEffect(Schema.fromJsonString(Envelope));

/**
 * Whether the answer of the command owns stdout.
 *
 * Another program reads an answer from there, so all else goes to stderr.
 */
export const HasAnswer = Context.Reference<boolean>("mze/Output/HasAnswer", {
  defaultValue: () => false,
});

export interface Interface {
  readonly emit: (event: Event) => Effect.Effect<void, Terminal.Unwritable>;
  readonly answer: (outcome: View.Outcome) => Effect.Effect<void, Terminal.Unwritable>;
  /** Shows the progress of one plan until the scope closes. */
  readonly progress: (options: {
    readonly verbose: boolean;
  }) => Effect.Effect<
    (progress: Plan.Progress) => Effect.Effect<void, Terminal.Unwritable>,
    Terminal.Unwritable,
    Scope.Scope
  >;
  /** Whether a person can answer a question here. */
  readonly canPrompt: Effect.Effect<boolean>;
}

export class Service extends Context.Service<Service, Interface>()("mze/Output") {}

/** Events and answers as JSON, for a program or an agent. */
export const json = Layer.effect(
  Service,
  Effect.gen(function* () {
    const terminal = yield* Terminal.Service;

    const emit = Effect.fnUntraced(function* (event: Event) {
      const isAside = Event.guards.Failed(event) || (yield* HasAnswer);
      const time = DateTime.formatIso(yield* DateTime.now);
      const text = yield* Effect.orDie(encode({ version: 4, time, event }));
      yield* terminal[isAside ? "stderr" : "stdout"].write(`${text}\n`);
    });

    return Service.of({
      answer: ({ json }) => Effect.flatMap(json, (text) => terminal.stdout.write(`${text}\n`)),
      canPrompt: Effect.succeed(false),
      emit,
      progress: () => Effect.succeed((progress) => emit(Phase.make({ progress }))),
    });
  }),
);

/** Text for a person. An answer is on stdout, and what the command says about its work is on stderr. */
export const human = Layer.effect(
  Service,
  Effect.gen(function* () {
    const stdio = yield* Stdio.Stdio;
    const terminal = yield* Terminal.Service;
    const region = yield* Ref.make(Option.none<Rows.Region>());
    const note = (...lines: ReadonlyArray<Line>) => Terminal.print(terminal.stderr, lines);

    const child = Effect.fnUntraced(function* (event: typeof Child.Type) {
      const current = yield* Ref.get(region);
      if (Option.isSome(current)) {
        return yield* current.value.child(event.phase, event.text);
      }
      const stream = (yield* HasAnswer) ? "stderr" : event.stream;
      return yield* terminal[stream].write(event.text);
    });

    return Service.of({
      answer: (outcome) =>
        Effect.flatMap(terminal.stdout.columns, (columns) =>
          Terminal.print(terminal.stdout, View.render(outcome, columns)),
        ),
      // A prompt draws on stdout, so both ends must be a terminal.
      canPrompt: Effect.all([stdio.stdinIsTerminal, stdio.stdoutIsTerminal], {
        concurrency: 1,
      }).pipe(Effect.map(([stdin, stdout]) => stdin && stdout)),
      emit: Event.match({
        Child: child,
        Failed: (problem) => note(...Text.problem(problem)),
        Note: ({ message }) => note(line`${hint("·")} ${prose(message)}`),
        // The rows show the progress of a plan.
        Phase: () => Effect.void,
        Started: ({ command }) => note(line`${hint("→")} ${strong(command)}`),
        Succeeded: ({ command, elapsedMillis }) =>
          note(line`${ok("✔")} ${strong(command)}  ${quiet(elapsed(elapsedMillis))}`),
      }),
      progress: (options) =>
        Effect.gen(function* () {
          const opened = yield* Rows.open(options).pipe(
            Effect.provideService(Terminal.Service, terminal),
          );
          yield* Effect.acquireRelease(Ref.set(region, Option.some(opened)), () =>
            Ref.set(region, Option.none()),
          );
          return opened.report;
        }),
    });
  }),
);

/** The event for errors that nothing has shown, if there are any. */
export const failed = (exitCode: number, problems: ReadonlyArray<Problem.Problem>) =>
  Failed.make({
    exitCode,
    help: problems.flatMap(({ help }) => help),
    reasons: problems.flatMap(({ reasons }) => reasons),
  });

export * as Output from "./output.ts";

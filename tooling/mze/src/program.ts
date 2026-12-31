import type { PlatformError } from "effect";
import {
  Array,
  Context,
  Effect,
  Layer,
  Match,
  Option,
  Predicate,
  Ref,
  Result,
  Runtime,
  Schema,
  Stream,
} from "effect";
import { ChildProcess, ChildProcessSpawner, CommandLine } from "effect/process";
import { constants } from "node:os";

import { Output } from "./output.ts";
import { Phase } from "./phase.ts";
import { help } from "./problem.ts";
import { Repository } from "./repository.ts";
import type { Terminal } from "./terminal.ts";

// Effect lists signals from every platform. Node exposes only those the host supports.
const signalNumbers: Partial<Record<ChildProcess.Signal, number>> = constants.signals;
const MAX_CAPTURED_OUTPUT = 16_384;
const MAX_SHOWN_LINES = 40;

/** The programs that `bun install` does not bring. */
const installs = new Map([
  ["docker", "Install Docker: https://docs.docker.com/get-started/get-docker/."],
  ["git", "Install Git: https://git-scm.com/downloads."],
]);

/** A program, its arguments, and where it starts. */
export interface Invocation {
  readonly words: ReadonlyArray<CommandLine.Word>;
  readonly directory: Repository.Directory;
  readonly env: Readonly<Record<string, string>>;
}

export class CommandFailed extends Schema.TaggedError<
  CommandFailed,
  { readonly brand: unique symbol }
>()("CommandFailed", {
  command: Schema.String,
  exitCode: Schema.Int,
  stderr: Schema.String,
  stdout: Schema.String,
  /** The output is on the screen, so the message does not repeat it. */
  isShown: Schema.Boolean,
}) {
  override readonly [Runtime.errorExitCode] = this.exitCode;
  override get message() {
    const output = Array.takeRight(
      `${this.stdout}\n${this.stderr}`.trim().split("\n"),
      MAX_SHOWN_LINES,
    ).join("\n");
    const head = `\`${this.command}\` stopped with code ${this.exitCode}`;
    return this.isShown || output === "" ? head : `${head}\n${output}`;
  }
}

export class ExecutableMissing extends Schema.TaggedError<
  ExecutableMissing,
  { readonly brand: unique symbol }
>()("ExecutableMissing", { executable: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 127;
  override get message() {
    return `\`${this.executable}\` is not installed, or PATH does not contain it`;
  }
  override get [help]() {
    return (
      installs.get(this.executable) ??
      "Run `bun install`, and start mze with `bun run mze`, which adds the tools of the workspace to PATH."
    );
  }
}

export class CommandNotRun extends Schema.TaggedError<
  CommandNotRun,
  { readonly brand: unique symbol }
>()("CommandNotRun", { command: Schema.String, reason: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 1;
  override get message() {
    return `Could not run \`${this.command}\`: ${this.reason}`;
  }
}

export type Error = CommandFailed | CommandNotRun | ExecutableMissing;

/** Another version of a program can print another format, so its text is never trusted. */
export class OutputUnreadable extends Schema.TaggedError<
  OutputUnreadable,
  { readonly brand: unique symbol }
>()("OutputUnreadable", { program: Schema.String, reason: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 1;
  override get message() {
    return `\`${this.program}\` printed something that mze cannot read: ${this.reason}`;
  }
}

/** Decodes what a program printed. */
export const decode =
  <S extends Schema.Top>(program: string, schema: S) =>
  (printed: S["Encoded"]) =>
    Schema.decodeEffect(schema)(printed).pipe(
      Effect.mapError(({ message }) => new OutputUnreadable({ program, reason: message })),
    );

export interface Interface {
  /** Shows the output as it arrives. */
  readonly run: (invocation: Invocation) => Effect.Effect<void, Error | Terminal.Unwritable>;
  /** Shows nothing, and gives stdout without its last line breaks, as `$(...)` does. */
  readonly read: (invocation: Invocation) => Effect.Effect<string, Error>;
}

export class Service extends Context.Service<Service, Interface>()("mze/Program") {}

type Template<A> = (
  strings: TemplateStringsArray,
  ...values: ReadonlyArray<CommandLine.TemplateExpression>
) => A;

/**
 * Programs that share their first words, their directory and their environment.
 *
 * There is no shell. Each `${value}` is one argument, whatever it contains,
 * and an array is one argument for each element. The template throws on shell
 * syntax before it makes an Effect, so a glob for the program needs quotes.
 *
 * ```ts
 * const vp = Program.within`vp run --log grouped`;
 * yield* vp.run`--filter './packages/*' build`;
 * const version = yield* Program.read`bun --version`;
 * ```
 */
export interface Programs {
  readonly run: Template<Effect.Effect<void, Error | Terminal.Unwritable, Service>>;
  readonly read: Template<Effect.Effect<string, Error, Service>>;
  /** Puts words in front of each program. */
  readonly within: Template<Programs>;
  /** Changes the directory, or adds to the environment. */
  readonly at: (place: Partial<Omit<Invocation, "words">>) => Programs;
}

const make = (base: Invocation): Programs => {
  const invocation: Template<Invocation> = (strings, ...values) => ({
    ...base,
    words: [...base.words, ...Result.getOrThrow(CommandLine.template(strings, ...values))],
  });
  return {
    at: ({ directory = base.directory, env = {} }) =>
      make({ ...base, directory, env: { ...base.env, ...env } }),
    read: (strings, ...values) => {
      const program = invocation(strings, ...values);
      return Service.use(({ read }) => read(program));
    },
    run: (strings, ...values) => {
      const program = invocation(strings, ...values);
      return Service.use(({ run }) => run(program));
    },
    within: (strings, ...values) => make(invocation(strings, ...values)),
  };
};

export const { at, read, run, within } = make({ directory: ".", env: {}, words: [] });

/** The command for a person. */
export const display = ({ words }: Pick<Invocation, "words">) => CommandLine.display(words);

/** The first word. Effect refuses to start a program whose name is a secret. */
const nameOf = ({ words: [first] }: Invocation) => (Predicate.isString(first) ? first : "");

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const output = yield* Output.Service;
    const repository = yield* Repository.Service;

    const execute = Effect.fnUntraced(function* <E>(
      invocation: Invocation,
      onText: (stream: Terminal.StreamName, text: string) => Effect.Effect<void, E>,
      isShown: boolean,
    ) {
      const command = display(invocation);
      const [, ...arguments_] = invocation.words;
      const executable = nameOf(invocation);
      yield* Effect.annotateCurrentSpan("process.command_line", command);

      const notRun = (error: PlatformError.PlatformError) =>
        Predicate.isTagged(error.reason, "NotFound")
          ? new ExecutableMissing({ executable })
          : new CommandNotRun({ command, reason: error.message });

      const handle = yield* spawner
        .spawn(
          ChildProcess.make(executable, arguments_, {
            cwd: repository.resolve(invocation.directory),
            env: invocation.env,
            extendEnv: true,
            forceKillAfter: "5 seconds",
            stderr: "pipe",
            stdin: "inherit",
            stdout: "pipe",
          }),
        )
        .pipe(Effect.mapError(notRun));

      const drain = Effect.fnUntraced(function* (stream: Terminal.StreamName) {
        const tail = yield* Ref.make("");
        yield* handle[stream].pipe(
          Stream.mapError(notRun),
          Stream.decodeText(),
          Stream.runForEach((text) =>
            Effect.andThen(
              Ref.update(tail, (all) => `${all}${text}`.slice(-MAX_CAPTURED_OUTPUT)),
              onText(stream, text),
            ),
          ),
        );
        return yield* Ref.get(tail);
      });

      const [status, stderr, stdout] = yield* Effect.all(
        [Effect.mapError(handle.exitStatus, notRun), drain("stderr"), drain("stdout")],
        { concurrency: "unbounded" },
      );
      const exitCode = Match.valueTags(status, {
        Exited: ({ code }) => Number(code),
        Signaled: ({ signal }) => 128 + (signalNumbers[signal] ?? 0),
      });

      return exitCode === 0
        ? stdout
        : yield* new CommandFailed({ command, exitCode, isShown, stderr, stdout });
    }, Effect.scoped);

    return Service.of({
      read: Effect.fn("Program.read")((invocation) =>
        Effect.map(
          execute(invocation, () => Effect.void, false),
          (text) => text.replace(/\n+$/, ""),
        ),
      ),
      run: Effect.fn("Program.run")(function* (invocation) {
        const phase = Option.getOrUndefined(yield* Phase.Current);
        const program = nameOf(invocation);
        yield* execute(
          invocation,
          (stream, text) =>
            output.emit(
              Output.Child.make(
                phase === undefined ? { program, stream, text } : { phase, program, stream, text },
              ),
            ),
          true,
        );
      }),
    });
  }),
);

export * as Program from "./program.ts";

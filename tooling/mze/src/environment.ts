import { Effect, FileSystem, Option, Path, Redacted, Schema, Stdio, Stream } from "effect";
import { Prompt } from "effect/cli";
import { parseEnv } from "node:util";

import { ChildCommand } from "./child-command.ts";
import { Output } from "./output.ts";
import type { Services } from "./services.ts";

/** The applications that start a process, and so own a complete contract. */
const APPLICATIONS = ["medusa", "storefront"] as const;
export type Application = (typeof APPLICATIONS)[number];

/** Where people and agents put their own values. Git ignores this file. */
const LOCAL_FILE = ".env.local";

/**
 * Stand-ins for the values that Compose assigns when the services start.
 *
 * They let Varlock resolve the contract while the services are down. Without
 * them, each missing port hides the real problems behind its own error.
 */
const SERVICE_VALUES = {
  DB_PASSWORD: "assigned-by-services",
  DB_PORT: "5432",
  REDIS_PORT: "6379",
} satisfies Partial<Services.Environment>;

/**
 * Where a value comes from. `services` items belong to Compose, and `mze`
 * injects them over any other source.
 */
export type Origin = "default" | "file" | "services" | "shell" | "unset";

export interface Item {
  readonly application: Application;
  readonly name: string;
  readonly origin: Origin;
  readonly sensitive: boolean;
  /** The file that supplies the value, relative to the application directory. */
  readonly file?: string;
  /** Why the contract rejects the value. */
  readonly problem?: string | undefined;
}

export class UnknownItem extends Schema.TaggedError<
  UnknownItem,
  { readonly brand: unique symbol }
>()("UnknownItem", {
  exitCode: Schema.Int,
  item: Schema.String,
}) {}

export class ItemOwnedByServices extends Schema.TaggedError<
  ItemOwnedByServices,
  { readonly brand: unique symbol }
>()("ItemOwnedByServices", {
  exitCode: Schema.Int,
  item: Schema.String,
}) {}

export class ValueRejected extends Schema.TaggedError<
  ValueRejected,
  { readonly brand: unique symbol }
>()("ValueRejected", {
  exitCode: Schema.Int,
  item: Schema.String,
  reason: Schema.String,
}) {}

export class ValueRequired extends Schema.TaggedError<
  ValueRequired,
  { readonly brand: unique symbol }
>()("ValueRequired", {
  exitCode: Schema.Int,
  item: Schema.String,
}) {}

export class PromptCancelled extends Schema.TaggedError<
  PromptCancelled,
  { readonly brand: unique symbol }
>()("PromptCancelled", {
  exitCode: Schema.Int,
}) {}

/** The part of `varlock load --format json-full` that `mze` reads. */
const ReportFromJson = Schema.fromJsonString(
  Schema.Struct({
    config: Schema.Record(
      Schema.String,
      Schema.Struct({ isSensitive: Schema.Boolean, value: Schema.optionalKey(Schema.Unknown) }),
    ),
    errors: Schema.optionalKey(
      Schema.Struct({
        configItems: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
      }),
    ),
    overrideKeys: Schema.Array(Schema.String),
    sources: Schema.Array(
      Schema.Struct({ path: Schema.optionalKey(Schema.String), type: Schema.String }),
    ),
  }),
);

const directory = (cwd: string, application: Application) =>
  Effect.map(Path.Path, (path) => path.join(cwd, "apps", application));

const load = Effect.fn("Environment.load")(function* (
  cwd: string,
  application: Application,
  values: Readonly<Record<string, string>> = {},
) {
  const commands = yield* ChildCommand.Service;
  const stdout = yield* commands
    .capture({
      executable: "varlock",
      // `--agent` redacts sensitive values, so none can reach an event or a log.
      arguments: ["load", "--agent", "--format", "json-full"],
      cwd: yield* directory(cwd, application),
      environment: { ...SERVICE_VALUES, ...values },
    })
    .pipe(
      Effect.map((result) => result.stdout),
      // An invalid contract exits 1 and still prints the report. Any other
      // failure, such as a schema syntax error, prints none.
      Effect.catchTag("CommandFailed", (error) =>
        Option.isSome(Schema.decodeOption(ReportFromJson)(error.stdout))
          ? Effect.succeed(error.stdout)
          : Effect.fail(error),
      ),
    );

  return yield* Schema.decodeEffect(ReportFromJson)(stdout).pipe(Effect.orDie);
});

/** Describe each item of one application, without any value. */
export const inspect = Effect.fn("Environment.inspect")(function* (
  cwd: string,
  application: Application,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* directory(cwd, application);
  const report = yield* load(cwd, application);

  // Varlock lists the sources from highest to lowest precedence.
  const files = yield* Effect.forEach(
    report.sources.flatMap((source) =>
      source.type === "schema" || source.path === undefined ? [] : [source.path],
    ),
    (file) =>
      Effect.map(fs.readFileString(path.join(root, file)), (text) => ({
        file,
        names: new Set(Object.keys(parseEnv(text))),
      })),
    { concurrency: "unbounded" },
  );

  return Object.entries(report.config).map(([name, { isSensitive, value }]): Item => {
    const problem = report.errors?.configItems?.[name];
    const item = {
      application,
      name,
      sensitive: isSensitive,
      problem,
    };

    if (name in SERVICE_VALUES) return { ...item, origin: "services" };
    if (report.overrideKeys.includes(name)) return { ...item, origin: "shell" };
    const file = files.find(({ names }) => names.has(name))?.file;
    if (file !== undefined) return { ...item, file, origin: "file" };
    return { ...item, origin: value === undefined && problem === undefined ? "unset" : "default" };
  });
});

const inspectAll = (cwd: string) =>
  Effect.forEach(APPLICATIONS, (application) => inspect(cwd, application), {
    concurrency: "unbounded",
  }).pipe(Effect.map((items) => items.flat()));

/** Report each item, its source and its state. Never report a value. */
export const list = Effect.fn("Environment.list")(function* (cwd: string) {
  const output = yield* Output.Service;
  for (const item of yield* inspectAll(cwd)) {
    yield* output.write({ command: "env", data: item, event: "environment", stream: "stdout" });
  }
});

const readValue = Effect.fn("Environment.readValue")(function* (name: string, mode: Output.Mode) {
  const stdio = yield* Stdio.Stdio;

  if (yield* stdio.stdinIsTerminal) {
    // A prompt draws on stdout, which must stay clean for NDJSON or a pipe.
    if (mode === "json" || !(yield* stdio.stdoutIsTerminal)) {
      return yield* new ValueRequired({ exitCode: 2, item: name });
    }
    return yield* Prompt.run(Prompt.Password({ message: name })).pipe(
      Effect.map(Redacted.value),
      Effect.catchTag("QuitError", () => Effect.fail(new PromptCancelled({ exitCode: 130 }))),
    );
  }

  const text = yield* stdio.stdin.pipe(Stream.decodeText(), Stream.mkString);
  return text.replace(/\r?\n$/, "");
});

/** Replace the assignment of `name`, or add one at the end. */
export const assign = (text: string, name: string, value: string): string => {
  const line = `${name}='${value}'`;
  const existing = new RegExp(`^(?:export\\s+)?${name}\\s*=.*$`, "m");
  if (existing.test(text)) return text.replace(existing, () => line);
  return `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}${line}\n`;
};

/**
 * Save one value for each application that declares it.
 *
 * The contract checks the value first, so a rejected value changes no file.
 */
export const set = Effect.fn("Environment.set")(function* (options: {
  readonly cwd: string;
  readonly mode: Output.Mode;
  readonly name: string;
}) {
  const { cwd, mode, name } = options;
  const fs = yield* FileSystem.FileSystem;
  const output = yield* Output.Service;
  const path = yield* Path.Path;

  const owners = (yield* inspectAll(cwd)).filter((item) => item.name === name);
  if (owners.length === 0) return yield* new UnknownItem({ exitCode: 2, item: name });
  if (owners.some((item) => item.origin === "services")) {
    return yield* new ItemOwnedByServices({ exitCode: 2, item: name });
  }

  const value = yield* readValue(name, mode);
  if (value === "") return yield* new ValueRequired({ exitCode: 2, item: name });
  // Single quotes keep `$` and `#` literal in an env file, but have no escape.
  if (/['\r\n]/.test(value)) {
    return yield* new ValueRejected({
      exitCode: 2,
      item: name,
      reason: "It cannot contain a single quote or a line break",
    });
  }

  yield* Effect.forEach(
    owners,
    (owner) =>
      Effect.gen(function* () {
        const report = yield* load(cwd, owner.application, { [name]: value });
        const reason = report.errors?.configItems?.[name];
        if (reason !== undefined)
          return yield* new ValueRejected({ exitCode: 2, item: name, reason });
      }),
    { concurrency: "unbounded", discard: true },
  );

  for (const owner of owners) {
    const file = path.join(yield* directory(cwd, owner.application), LOCAL_FILE);
    const current = (yield* fs.exists(file)) ? yield* fs.readFileString(file) : "";
    yield* fs.writeFileString(file, assign(current, name, value), { mode: 0o600 });
    const shadowed = owner.origin === "shell" ? " The shell also sets it, and the shell wins." : "";
    yield* output.write({
      command: "env set",
      data: { message: `Saved ${name} to ${path.relative(cwd, file)}.${shadowed}` },
      event: "message",
      stream: "stdout",
    });
  }
});

export * as Environment from "./environment.ts";

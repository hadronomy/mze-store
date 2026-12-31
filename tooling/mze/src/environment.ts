import {
  Array,
  Effect,
  FileSystem,
  Match,
  Option,
  Redacted,
  Runtime,
  Schema,
  Stdio,
  Stream,
} from "effect";
import { Prompt } from "effect/cli";
import { parseEnv } from "node:util";

import { Output } from "./output.ts";
import { help } from "./problem.ts";
import { Program } from "./program.ts";
import { applications, Repository } from "./repository.ts";
import type { Application } from "./repository.ts";
import type { Services } from "./services.ts";
import { View } from "./view.ts";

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

/** Where the value of a variable comes from. The value itself is never here. */
export const Source = Schema.TaggedUnion({
  /** The schema has a value for development. */
  Default: {},
  /** A file in the directory of the application. */
  File: { path: Schema.String },
  Shell: {},
  /** Compose assigns it, and `mze` puts it over any other source. */
  Services: {},
  Unset: {},
  /** The contract refuses the value. */
  Rejected: { reason: Schema.String },
});
type Source = typeof Source.Type;

export const Variable = Schema.Struct({
  application: Schema.Literals(applications),
  name: Schema.String,
  sensitive: Schema.Boolean,
  source: Source,
});
export interface Variable extends Schema.Schema.Type<typeof Variable> {}

export class VariableUnknown extends Schema.TaggedError<
  VariableUnknown,
  { readonly brand: unique symbol }
>()("VariableUnknown", { variable: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 2;
  override get message() {
    return `No application declares ${this.variable}`;
  }
  override get [help]() {
    return "Run `bun run mze env` to see the names.";
  }
}

export class VariableOwnedByServices extends Schema.TaggedError<
  VariableOwnedByServices,
  { readonly brand: unique symbol }
>()("VariableOwnedByServices", { variable: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 2;
  override get message() {
    return `Compose assigns ${this.variable} when the services start, so a saved value has no effect`;
  }
}

export class ValueRejected extends Schema.TaggedError<
  ValueRejected,
  { readonly brand: unique symbol }
>()("ValueRejected", { variable: Schema.String, reason: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 2;
  override get message() {
    return `${this.variable} was not saved. ${this.reason}`;
  }
}

export class ValueMissing extends Schema.TaggedError<
  ValueMissing,
  { readonly brand: unique symbol }
>()("ValueMissing", { variable: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 2;
  override get message() {
    return `There is no value for ${this.variable}`;
  }
  override get [help]() {
    return `Send it on stdin: \`bun run mze env set ${this.variable} < file\`.`;
  }
}

/** The part of `varlock load --format json-full` that `mze` reads. */
const Report = Schema.fromJsonString(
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

const load = Effect.fn("Environment.load")(function* (
  application: Application,
  values: Readonly<Record<string, string>> = {},
) {
  const varlock = Program.at({
    directory: `apps/${application}`,
    env: { ...SERVICE_VALUES, ...values },
  });
  // `--agent` redacts sensitive values, so none can reach an event or a log.
  const text = yield* varlock.read`varlock load --agent --format json-full`.pipe(
    // An invalid contract exits 1 and still prints the report. Any other
    // failure, such as a schema syntax error, prints none.
    Effect.catchTag("CommandFailed", (error) =>
      Option.isSome(Schema.decodeOption(Report)(error.stdout))
        ? Effect.succeed(error.stdout)
        : Effect.fail(error),
    ),
  );
  return yield* Program.decode("varlock load", Report)(text);
});

/** Describes each variable of one application, without any value. */
export const inspect = Effect.fn("Environment.inspect")(function* (application: Application) {
  const fs = yield* FileSystem.FileSystem;
  const repository = yield* Repository.Service;
  const report = yield* load(application);

  // Varlock lists the sources from highest to lowest precedence.
  const files = yield* Effect.forEach(
    report.sources.flatMap(({ path, type }) =>
      type === "schema" || path === undefined ? [] : [path],
    ),
    (path) =>
      Effect.map(fs.readFileString(repository.resolve("apps", application, path)), (text) => ({
        names: new Set(Object.keys(parseEnv(text))),
        path,
      })),
    { concurrency: "unbounded" },
  );

  const sourceOf = (name: string, hasValue: boolean): Source => {
    const { Default, File, Rejected, Services, Shell, Unset } = Source.cases;
    const reason = report.errors?.configItems?.[name];
    if (reason !== undefined) {
      return Rejected.make({ reason });
    }
    if (name in SERVICE_VALUES) {
      return Services.make({});
    }
    if (report.overrideKeys.includes(name)) {
      return Shell.make({});
    }
    const file = files.find(({ names }) => names.has(name));
    if (file !== undefined) {
      return File.make({ path: file.path });
    }
    return hasValue ? Default.make({}) : Unset.make({});
  };

  return Object.entries(report.config).map(([name, { isSensitive, value }]): Variable => ({
    application,
    name,
    sensitive: isSensitive,
    source: sourceOf(name, value !== undefined),
  }));
});

export const list = Effect.map(
  Effect.forEach(applications, inspect, { concurrency: "unbounded" }),
  Array.flatten,
);

export const view = View.make({
  groups: applications,
  items: (variables) =>
    variables.map(({ application, name, source }) => ({
      group: application,
      name,
      state: Match.valueTags(source, {
        Default: () => View.fact("default"),
        File: ({ path }) => View.fact(path),
        Rejected: ({ reason }) => View.bad(reason, `Run \`bun run mze env set ${name}\`.`),
        Services: () => View.fact("assigned when the services start"),
        Shell: () => View.fact("shell"),
        Unset: () => View.notice("not set"),
      }),
    })),
  noun: "variable",
  result: Schema.Array(Variable),
});

const readValue = Effect.fnUntraced(function* (variable: string) {
  const output = yield* Output.Service;
  const stdio = yield* Stdio.Stdio;

  if (yield* output.canPrompt) {
    return yield* Prompt.run(Prompt.Password({ message: variable })).pipe(
      Effect.map(Redacted.value),
      // Ctrl-C stops the command, as it does everywhere else.
      Effect.catchTag("QuitError", () => Effect.interrupt),
    );
  }
  if (yield* stdio.stdinIsTerminal) {
    return "";
  }
  const text = yield* stdio.stdin.pipe(Stream.decodeText(), Stream.mkString);
  return text.replace(/\r?\n$/, "");
});

/** Replaces the assignment of `name`, or adds one at the end. */
export const assign = (text: string, name: string, value: string): string => {
  const line = `${name}='${value}'`;
  const existing = new RegExp(`^(?:export\\s+)?${name}\\s*=.*$`, "m");
  if (existing.test(text)) {
    return text.replace(existing, () => line);
  }
  return `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}${line}\n`;
};

/** One file that has the new value. */
export const Saved = Schema.Struct({
  application: Schema.Literals(applications),
  name: Schema.String,
  path: Schema.String,
  /** The shell also has a value, and the shell wins. */
  isShadowed: Schema.Boolean,
});

/**
 * Saves one value for each application that declares the variable.
 *
 * The contract checks the value first, so a rejected value changes no file.
 */
export const set = Effect.fn("Environment.set")(function* (variable: string) {
  const fs = yield* FileSystem.FileSystem;
  const repository = yield* Repository.Service;

  const owners = (yield* list).filter(({ name }) => name === variable);
  if (owners.length === 0) {
    return yield* new VariableUnknown({ variable });
  }
  if (variable in SERVICE_VALUES) {
    return yield* new VariableOwnedByServices({ variable });
  }

  const value = yield* readValue(variable);
  if (value === "") {
    return yield* new ValueMissing({ variable });
  }
  // Single quotes keep `$` and `#` literal in an env file, but have no escape.
  if (/['\r\n]/.test(value)) {
    return yield* new ValueRejected({
      reason: "It cannot contain a single quote or a line break",
      variable,
    });
  }

  yield* Effect.forEach(
    owners,
    Effect.fnUntraced(function* ({ application }) {
      const report = yield* load(application, { [variable]: value });
      const reason = report.errors?.configItems?.[variable];
      if (reason !== undefined) {
        return yield* new ValueRejected({ reason, variable });
      }
    }),
    { concurrency: "unbounded", discard: true },
  );

  return yield* Effect.forEach(
    owners,
    Effect.fnUntraced(function* ({ application, source }) {
      const path = `apps/${application}/${LOCAL_FILE}`;
      const file = repository.resolve(path);
      const current = (yield* fs.exists(file)) ? yield* fs.readFileString(file) : "";
      yield* fs.writeFileString(file, assign(current, variable, value), { mode: 0o600 });
      return { application, isShadowed: Source.guards.Shell(source), name: variable, path };
    }),
    { concurrency: "unbounded" },
  );
});

export const savedView = View.make({
  groups: applications,
  items: (all) =>
    all.map(({ application, isShadowed, name, path }) => ({
      group: application,
      name,
      state: isShadowed
        ? View.notice(`saved to ${path}, but the shell also sets it, and the shell wins`)
        : View.fact(`saved to ${path}`),
    })),
  noun: "file",
  result: Schema.Array(Saved),
});

export * as Environment from "./environment.ts";

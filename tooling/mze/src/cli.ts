import { Effect, Layer, Match, Option, Runtime, Schema } from "effect";
import { Argument, CliOutput, Command, Flag } from "effect/cli";

import { Buy } from "./buy.ts";
import { Database } from "./database.ts";
import { Dev } from "./dev.ts";
import { Docker } from "./docker.ts";
import { Doctor } from "./doctor.ts";
import { Environment } from "./environment.ts";
import { Output } from "./output.ts";
import type { Plan } from "./plan.ts";
import { Program } from "./program.ts";
import { Repository } from "./repository.ts";
import { Run } from "./run.ts";
import { Services } from "./services.ts";
import { Setup } from "./setup.ts";
import { StandIns } from "./stand-ins.ts";
import { Tasks } from "./tasks.ts";
import { Terminal } from "./terminal.ts";

const root = Command.make("mze").pipe(
  Command.withDescription("Run MZE Store development and repository workflows."),
  Command.withSharedFlags({
    json: Flag.Boolean("json").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Write the answer as JSON, or the work as NDJSON events."),
    ),
    verbose: Flag.Boolean("verbose").pipe(
      Flag.withDefault(false),
      Flag.withAlias("v"),
      Flag.withDescription(
        "Show the output of every task, one phase after another. The NDJSON events always have it.",
      ),
    ),
  }),
);

const planned = <E, R>(name: string, description: string, plan: Plan.Plan<string, E, R>) =>
  Command.make(name, {}, () =>
    Effect.flatMap(root, ({ verbose }) => Run.plan(name, plan, { verbose })),
  ).pipe(Command.withDescription(description));

const setup = Command.make("setup", {}, () => Run.work("setup", Setup.run)).pipe(
  Command.withDescription("Check the local tools and install the Git hooks."),
);

const environmentSet = Command.make("set", { name: Argument.String("name") }, ({ name }) =>
  Run.answer(Environment.savedView, Environment.set(name)),
).pipe(
  Command.withDescription(
    "Save your own value in the ignored .env.local file. Asks for it with hidden input, or reads it from stdin.",
  ),
);
const environment = Command.make("env", {}, () =>
  Run.answer(Environment.view, Environment.list),
).pipe(
  Command.withDescription("List each environment variable and its source, without the values."),
  Command.withSubcommands([environmentSet]),
);

const doctor = Command.make("doctor", {}, () => Run.answer(Doctor.view, Doctor.run)).pipe(
  Command.withDescription("Inspect local tooling without changing it."),
);

const dev = Command.make(
  "dev",
  { target: Argument.Literals("target", ["storefront"] as const).pipe(Argument.optional) },
  ({ target }) => Run.work("dev", Dev.run(Option.getOrElse(target, () => "all" as const))),
).pipe(Command.withDescription("Start healthy services and development applications."));

const buy = Command.make("buy", {}, () => Run.work("buy", Buy.run)).pipe(
  Command.withDescription("Place a sample Order while `mze dev` runs, and send its email."),
);

const test = Command.make(
  "test",
  { target: Argument.Literals("target", ["e2e"] as const).pipe(Argument.optional) },
  ({ target }) =>
    Option.isSome(target)
      ? Run.work("test e2e", Tasks.testEndToEnd)
      : Effect.flatMap(root, ({ verbose }) => Run.plan("test", Tasks.test, { verbose })),
).pipe(
  Command.withDescription("Test the workspace with healthy services, or the shop end to end."),
);

const format = Command.make("format", {}, () => Run.work("format", Tasks.format)).pipe(
  Command.withDescription("Format every file."),
);

const services = Command.make("services").pipe(
  Command.withDescription("Control the PostgreSQL and Redis of this worktree."),
  Command.withSubcommands([
    Command.make("start", {}, () => Run.answer(Services.view, Services.start)).pipe(
      Command.withDescription("Start the services, and show their ports when they are healthy."),
    ),
    Command.make("stop", {}, () => Run.work("services stop", Services.stop)).pipe(
      Command.withDescription("Stop the services and keep their data."),
    ),
    Command.make("status", {}, () => Run.answer(Services.view, Services.status)).pipe(
      Command.withDescription("Show the health and the port of each service."),
    ),
  ]),
);

const databaseCommand = (operation: Database.Operation, description: string) =>
  Command.make(operation, {}, () => Run.work(`db ${operation}`, Database.run(operation))).pipe(
    Command.withDescription(description),
  );
const database = Command.make("db").pipe(
  Command.withDescription("Work with the Better Auth database schema."),
  Command.withSubcommands([
    Command.make(
      "push",
      {
        acceptDataLoss: Flag.Boolean("accept-data-loss").pipe(
          Flag.withDefault(false),
          Flag.withDescription("Accept schema changes that can delete data."),
        ),
      },
      (options) => Run.work("db push", Database.push(options)),
    ).pipe(Command.withDescription("Make the database match the schema, without a migration.")),
    databaseCommand("generate", "Write a migration for the schema changes."),
    databaseCommand("migrate", "Apply the migrations."),
    databaseCommand("studio", "Open Drizzle Studio."),
  ]),
);

const auth = Command.make("auth").pipe(
  Command.withDescription("Maintain the Better Auth schema."),
  Command.withSubcommands([
    Command.make("schema", {}, () => Run.work("auth schema", Tasks.authSchema)).pipe(
      Command.withDescription("Generate the Drizzle schema from the Better Auth options."),
    ),
  ]),
);

const docker = Command.make("docker").pipe(
  Command.withDescription("Run the production images with Compose."),
  Command.withSubcommands([
    Command.make("build", {}, () => Run.work("docker build", Docker.build)).pipe(
      Command.withDescription("Build the images."),
    ),
    Command.make("up", {}, () => Run.work("docker up", Docker.up)).pipe(
      Command.withDescription("Build and start everything, and wait until it is healthy."),
    ),
    Command.make(
      "down",
      {
        deleteVolumes: Flag.Boolean("delete-volumes").pipe(
          Flag.withDefault(false),
          Flag.withDescription("Delete persistent PostgreSQL and Redis volumes."),
        ),
      },
      (options) => Run.work("docker down", Docker.down(options)),
    ).pipe(Command.withDescription("Stop everything and keep the volumes.")),
    Command.make("logs", {}, () => Run.work("docker logs", Docker.logs)).pipe(
      Command.withDescription("Follow the logs."),
    ),
  ]),
);

const command = root.pipe(
  Command.withSubcommands([
    setup,
    environment,
    doctor,
    dev,
    buy,
    planned("build", "Build the packages and the applications.", Tasks.build),
    planned("check", "Check the types, the format and the lint rules.", Tasks.check),
    test,
    planned("lint", "Check the lint rules.", Tasks.lint),
    format,
    services,
    database,
    auth,
    docker,
  ]),
);

/** The command line is wrong. The presenter below already said why. */
class UsageInvalid extends Schema.TaggedError<UsageInvalid, { readonly brand: unique symbol }>()(
  "UsageInvalid",
  {},
) {
  override readonly [Runtime.errorExitCode] = 2;
  override readonly [Runtime.errorReported] = false;
}

/** Effect gives help and usage errors as data, so they go through the same output as all else. */
const presenter = (options: { readonly json: boolean }) =>
  Layer.effect(
    CliOutput.Presenter,
    Effect.gen(function* () {
      const output = yield* Output.Service;
      const plain = CliOutput.defaultFormatter({ colors: false });
      const note = (message: string) => Effect.ignore(output.emit(Output.Note.make({ message })));

      return {
        present: Match.valueTags({
          Help: (event) =>
            options.json
              ? note(plain.formatHelpDoc(event.helpDoc))
              : CliOutput.defaultPresenter.present(event),
          InvalidInvocation: ({ commandPath, errors }) =>
            Effect.ignore(
              output.emit(
                Output.failed(2, [
                  {
                    help: [`Run \`bun run ${commandPath.join(" ")} --help\`.`],
                    reasons: errors.map(({ message }) => message),
                  },
                ]),
              ),
            ),
          Version: (event) =>
            options.json
              ? note(plain.formatVersion(event.name, event.version))
              : CliOutput.defaultPresenter.present(event),
        }),
      };
    }),
  );

export const run = (arguments_: ReadonlyArray<string>) => {
  // A usage error needs its format before the parser can give the flag.
  const json = arguments_.includes("--json");
  const layer = Layer.mergeAll(Program.layer, StandIns.layer, presenter({ json })).pipe(
    Layer.provideMerge(Layer.mergeAll(json ? Output.json : Output.human, Repository.layer)),
    Layer.provide(Terminal.layer),
  );

  return Command.runWith(command, { version: "1.0.0" })(arguments_).pipe(
    Effect.catchTag("ShowHelp", ({ errors }) =>
      errors.length === 0 ? Effect.void : Effect.fail(new UsageInvalid()),
    ),
    Run.reported,
    Effect.provide(layer),
  );
};

export * as Cli from "./cli.ts";

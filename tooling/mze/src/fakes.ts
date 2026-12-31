import { ConfigProvider, Effect, Layer, Predicate, Ref } from "effect";

import { Output } from "./output.ts";
import { Program } from "./program.ts";
import type { Repository } from "./repository.ts";

export interface Call {
  readonly command: string;
  readonly directory: Repository.Directory;
  readonly env: Readonly<Record<string, string>>;
}

/** Programs that only record their call. `respond` gives stdout, or fails. */
export const programs = (
  respond: (call: Call) => string | Effect.Effect<string, Program.Error> = () => "",
) => {
  const calls = Ref.makeUnsafe<ReadonlyArray<Call>>([]);
  const start = Effect.fnUntraced(function* ({ directory, env, words }: Program.Invocation) {
    const call = { command: Program.display({ words }), directory, env };
    yield* Ref.update(calls, (all) => [...all, call]);
    const response = respond(call);
    return Predicate.isString(response) ? response : yield* response;
  });
  return {
    calls: Ref.get(calls),
    commands: Effect.map(Ref.get(calls), (all) => all.map(({ command }) => command)),
    layer: Layer.succeed(
      Program.Service,
      Program.Service.of({
        read: (invocation) => Effect.map(start(invocation), (text) => text.replace(/\n+$/, "")),
        run: (invocation) => Effect.asVoid(start(invocation)),
      }),
    ),
  };
};

export const commandFailed = (fields: Partial<Program.CommandFailed> = {}) =>
  new Program.CommandFailed({
    command: fields.command ?? "vp run",
    exitCode: fields.exitCode ?? 1,
    isShown: fields.isShown ?? true,
    stderr: fields.stderr ?? "",
    stdout: fields.stdout ?? "",
  });

/** An output that only records its events. */
export const output = (options: { readonly canPrompt?: boolean } = {}) => {
  const events = Ref.makeUnsafe<ReadonlyArray<Output.Event>>([]);
  const emit = (event: Output.Event) => Ref.update(events, (all) => [...all, event]);
  return {
    events: Ref.get(events),
    layer: Layer.succeed(
      Output.Service,
      Output.Service.of({
        answer: () => Effect.void,
        canPrompt: Effect.succeed(options.canPrompt ?? false),
        emit,
        progress: () => Effect.succeed((progress) => emit(Output.Phase.make({ progress }))),
      }),
    ),
  };
};

/** One line of `docker compose ps --format json`. */
const container = (service: string, health: string, target: number, published: number) =>
  JSON.stringify({
    Health: health,
    Publishers: [{ PublishedPort: published, TargetPort: target }],
    Service: service,
  });

export const containers = (health: { readonly redis?: string } = {}) =>
  [
    container("postgres", "healthy", 5432, 41_001),
    container("redis", health.redis ?? "healthy", 6379, 41_002),
  ].join("\n");

/** What `Services.environment` gives for `containers()` and an empty environment. */
export const serviceEnvironment = {
  DB_HOST: "localhost",
  DB_PASSWORD: "mze-local-postgres",
  DB_PORT: "41001",
  DB_USERNAME: "postgres",
  POSTGRES_PASSWORD: "mze-local-postgres",
  REDIS_PORT: "41002",
};

/** Replaces the environment of the process that runs the tests. */
export const withEnv = (env: Readonly<Record<string, string>>) =>
  Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env }));

export * as Fakes from "./fakes.ts";

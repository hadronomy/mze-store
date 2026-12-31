import { Config, Effect, Match, Redacted, Runtime, Schema } from "effect";

import { Docker } from "./docker.ts";
import { help } from "./problem.ts";
import { Program } from "./program.ts";
import { View } from "./view.ts";

/** The services that each worktree owns, with the port inside the container. */
const containerPorts = { postgres: 5432, redis: 6379 } as const;
export type Name = keyof typeof containerPorts;
const names = ["postgres", "redis"] as const satisfies ReadonlyArray<Name>;

/** A port exists only while its service is healthy. */
export const Condition = Schema.TaggedUnion({
  Healthy: { port: Schema.Int },
  Unhealthy: { health: Schema.String },
  Stopped: {},
});

export const Status = Schema.Struct({ service: Schema.Literals(names), condition: Condition });
export interface Status extends Schema.Schema.Type<typeof Status> {}

/**
 * The values Compose assigns this worktree, injected into every child process.
 *
 * These are parts, never connection strings. The root `.env.schema` composes
 * `DATABASE_URL` and `REDIS_URL` from them, so the shape of a connection string
 * is written in one place. Each key here matches an item that schema declares
 * `@required` with no default — rename one side only and the child stops rather
 * than falling back to a stale default port.
 */
export type Environment = Readonly<
  Record<
    "DB_HOST" | "DB_PASSWORD" | "DB_PORT" | "DB_USERNAME" | "POSTGRES_PASSWORD" | "REDIS_PORT",
    string
  >
>;

export class ServiceUnhealthy extends Schema.TaggedError<
  ServiceUnhealthy,
  { readonly brand: unique symbol }
>()("ServiceUnhealthy", { exitCode: Schema.Int, services: Schema.Array(Schema.Literals(names)) }) {
  override readonly [Runtime.errorExitCode] = this.exitCode;
  override get message() {
    return `${this.services.join(" and ")} did not become healthy. The containers still run`;
  }
  override get [help]() {
    return `Run \`docker compose logs ${this.services.join(" ")}\` to see why.`;
  }
}

/** The part of `docker compose ps --format json` that `mze` reads. It prints one line for each container. */
const Container = Schema.fromJsonString(
  Schema.Struct({
    Health: Schema.String,
    Publishers: Schema.Array(Schema.Struct({ PublishedPort: Schema.Int, TargetPort: Schema.Int })),
    Service: Schema.String,
  }),
);

const decodeContainers = Program.decode("docker compose ps", Schema.Array(Container));

/** Asks Compose about each service. It starts nothing. */
export const status = Effect.gen(function* () {
  const text = yield* Docker.compose.read`ps --format json ${names}`;
  const containers = yield* decodeContainers(text.split("\n").filter((line) => line !== ""));

  return names.map((service): Status => {
    const { Healthy, Stopped, Unhealthy } = Condition.cases;
    const container = containers.find(({ Service }) => Service === service);
    if (container === undefined) {
      return { condition: Stopped.make({}), service };
    }
    if (container.Health !== "healthy") {
      return { condition: Unhealthy.make({ health: container.Health }), service };
    }
    const port = container.Publishers.find(
      ({ PublishedPort, TargetPort }) =>
        TargetPort === containerPorts[service] && PublishedPort !== 0,
    )?.PublishedPort;
    return {
      condition:
        port === undefined
          ? Unhealthy.make({ health: "healthy, but it publishes no port" })
          : Healthy.make({ port }),
      service,
    };
  });
}).pipe(Effect.withSpan("Services.status"));

/** Keep this equal to the default in docker-compose.yml, which explains the choice. */
const LOCAL_PASSWORD = "mze-local-postgres";

const password = Config.Redacted("POSTGRES_PASSWORD").pipe(
  Config.withDefault(Redacted.make(LOCAL_PASSWORD)),
  // The default makes a missing value impossible, so a failure here is a broken provider.
  Effect.orDie,
  Effect.map((value) => Redacted.value(value) || LOCAL_PASSWORD),
);

/** Starts the services, and waits until they are healthy. */
export const start = Effect.gen(function* () {
  yield* Docker.compose.at({
    env: { POSTGRES_DURABILITY: "off", POSTGRES_PASSWORD: yield* password },
  }).run`up -d --wait --wait-timeout 60 ${names}`.pipe(
    Effect.catchTag("CommandFailed", ({ exitCode }) =>
      Effect.fail(new ServiceUnhealthy({ exitCode, services: names })),
    ),
  );
  return yield* status;
}).pipe(Effect.withSpan("Services.start"));

const connect = Effect.fnUntraced(function* (all: ReadonlyArray<Status>) {
  const portOf = (name: Name) => {
    const condition = all.find(({ service }) => service === name)?.condition;
    return condition?._tag === "Healthy"
      ? Effect.succeed(String(condition.port))
      : Effect.fail(new ServiceUnhealthy({ exitCode: 1, services: [name] }));
  };
  const secret = yield* password;

  return {
    // Medusa test-utils enables TLS unless its generated URL contains this
    // literal. The worktree PostgreSQL service does not provide TLS.
    DB_HOST: "localhost",
    // Passed raw. The schema rejects any character that would need
    // percent-encoding, so a password that cannot go into a URL fails at the
    // contract rather than composing into a malformed one.
    DB_PASSWORD: secret,
    DB_PORT: yield* portOf("postgres"),
    DB_USERNAME: "postgres",
    POSTGRES_PASSWORD: secret,
    REDIS_PORT: yield* portOf("redis"),
  } satisfies Environment;
});

/** The values that connect a program to the services that run. It starts nothing. */
export const connection = Effect.flatMap(status, connect).pipe(
  Effect.withSpan("Services.connection"),
);

/** Starts the services, and gives the values that connect a program to them. */
export const environment = Effect.flatMap(start, connect).pipe(
  Effect.withSpan("Services.environment"),
);

export const stop = Docker.compose.run`stop ${names}`;

/** One service in words. */
export const describe = ({ condition }: Status) =>
  Match.valueTags(condition, {
    Healthy: ({ port }) => `port ${port}`,
    Stopped: () => "not running",
    Unhealthy: ({ health }) => health,
  });

export const view = View.make({
  groups: ["services"],
  items: (all) =>
    all.map((each) => ({
      group: "services" as const,
      name: each.service,
      state: Match.valueTags(each.condition, {
        Healthy: () => View.fact(describe(each)),
        Stopped: () => View.notice(describe(each)),
        Unhealthy: () =>
          View.bad(describe(each), `Run \`docker compose logs ${each.service}\` to see why.`),
      }),
    })),
  noun: "service",
  result: Schema.Array(Status),
});

export * as Services from "./services.ts";

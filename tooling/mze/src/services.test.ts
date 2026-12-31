import { expect, it } from "@effect/vitest";
import { Effect, Runtime } from "effect";

import { Fakes } from "./fakes.ts";
import { help } from "./problem.ts";
import { Services } from "./services.ts";

it.effect("starts healthy services and gives the values that connect to them", () => {
  const programs = Fakes.programs(({ command }) =>
    command.startsWith("docker compose ps") ? Fakes.containers() : "",
  );
  return Effect.gen(function* () {
    // Parts only. The root .env.schema composes the connection strings, so a
    // URL here would mean that two places write the same shape.
    expect(yield* Services.environment).toEqual({
      ...Fakes.serviceEnvironment,
      DB_PASSWORD: "worktree-password",
      POSTGRES_PASSWORD: "worktree-password",
    });
    expect((yield* programs.calls)[0]).toEqual({
      command: "docker compose up -d --wait --wait-timeout 60 postgres redis",
      directory: ".",
      env: { POSTGRES_DURABILITY: "off", POSTGRES_PASSWORD: "worktree-password" },
    });
  }).pipe(
    Effect.provide(programs.layer),
    Fakes.withEnv({ POSTGRES_PASSWORD: "worktree-password" }),
  );
});

it.effect("says how to find the reason when a service does not become healthy", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(Services.start);
    expect(error._tag).toBe("ServiceUnhealthy");
    expect(Runtime.getErrorExitCode(error)).toBe(17);
    expect(error[help]).toContain("docker compose logs postgres redis");
  }).pipe(
    Effect.provide(Fakes.programs(() => Effect.fail(Fakes.commandFailed({ exitCode: 17 }))).layer),
    Fakes.withEnv({}),
  ),
);

it.effect("refuses to connect to a service that has no port", () =>
  Effect.gen(function* () {
    expect(yield* Effect.flip(Services.environment)).toMatchObject({
      _tag: "ServiceUnhealthy",
      services: ["redis"],
    });
  }).pipe(
    Effect.provide(Fakes.programs(() => Fakes.containers({ redis: "starting" })).layer),
    Fakes.withEnv({}),
  ),
);

it.effect("tells a stopped service from an unhealthy one", () =>
  Effect.gen(function* () {
    expect(yield* Services.status).toEqual([
      { condition: { _tag: "Stopped" }, service: "postgres" },
      { condition: { _tag: "Stopped" }, service: "redis" },
    ]);
  }).pipe(Effect.provide(Fakes.programs().layer)),
);

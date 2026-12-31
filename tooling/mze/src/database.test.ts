import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { Database } from "./database.ts";
import { Fakes } from "./fakes.ts";

const withServices = () =>
  Fakes.programs(({ command }) =>
    command.startsWith("docker compose ps") ? Fakes.containers() : "",
  );

it.effect("starts nothing for a push without consent", () => {
  const programs = withServices();
  return Effect.gen(function* () {
    const error = yield* Effect.flip(Database.push({ acceptDataLoss: false }));
    expect(error._tag).toBe("DataLossNotAccepted");
    expect(yield* programs.calls).toEqual([]);
  }).pipe(Effect.provide(programs.layer));
});

it.effect("passes the consent on, because Drizzle cannot ask here", () => {
  const programs = withServices();
  return Effect.gen(function* () {
    yield* Database.push({ acceptDataLoss: true });
    expect((yield* programs.calls).at(-1)).toEqual({
      command: "vp run --filter @mze-store/db db:push --force",
      directory: ".",
      env: Fakes.serviceEnvironment,
    });
  }).pipe(Effect.provide(programs.layer), Fakes.withEnv({}));
});

it.effect.each(["generate", "migrate", "studio"] as const)("never forces %s", (operation) => {
  const programs = withServices();
  return Effect.gen(function* () {
    yield* Database.run(operation);
    expect((yield* programs.commands).at(-1)).toBe(`vp run --filter @mze-store/db db:${operation}`);
  }).pipe(Effect.provide(programs.layer), Fakes.withEnv({}));
});

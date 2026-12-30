import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { Docker } from "./docker.ts";
import { Fakes } from "./fakes.ts";

it.effect("waits for the applications, and keeps the volumes unless told otherwise", () => {
  const programs = Fakes.programs();
  return Effect.gen(function* () {
    yield* Docker.up;
    yield* Docker.down({ deleteVolumes: false });
    yield* Docker.down({ deleteVolumes: true });
    expect(yield* programs.commands).toEqual([
      "docker compose up -d --build --wait --wait-timeout 180",
      "docker compose down",
      "docker compose down --volumes",
    ]);
  }).pipe(Effect.provide(programs.layer));
});

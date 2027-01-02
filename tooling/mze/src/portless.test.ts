import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { Fakes } from "./fakes.ts";
import { Portless } from "./portless.ts";
import { help } from "./problem.ts";

const medusaEnvironment = {
  ...Fakes.serviceEnvironment,
  ACCOUNT_SERVICE_URL: "https://storefront.mze-store.localhost",
};

it.effect("turns the conflict of the shared Medusa address into an instruction", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(Portless.medusa(medusaEnvironment));
    expect(error._tag).toBe("MedusaRouteTaken");
    expect(error[help]).toContain("bun run mze dev storefront");
    expect(error[help]).toContain("Do not use `--force`");
  }).pipe(
    Effect.provide(
      Fakes.programs(() =>
        Effect.fail(
          Fakes.commandFailed({
            stderr:
              'Error: "medusa.mze-store.localhost" is already registered by a running process',
          }),
        ),
      ).layer,
    ),
  ),
);

it.effect("keeps any other failure of Medusa", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(Portless.medusa(medusaEnvironment));
    expect(error).toMatchObject({ _tag: "CommandFailed", exitCode: 3 });
  }).pipe(
    Effect.provide(Fakes.programs(() => Effect.fail(Fakes.commandFailed({ exitCode: 3 }))).layer),
  ),
);

it.effect("names the owner of the shared Medusa address", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(Portless.checkMedusaRoute);
    expect(error).toMatchObject({ _tag: "MedusaRouteTaken", owner: "pid 1234" });
  }).pipe(
    Effect.provide(
      Fakes.programs(() => "https://medusa.mze-store.localhost -> localhost:4321 (pid 1234)\n")
        .layer,
    ),
  ),
);

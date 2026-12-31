import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Layer, Runtime } from "effect";

import { Dev } from "./dev.ts";
import { Fakes } from "./fakes.ts";
import type { Program } from "./program.ts";
import { Repository } from "./repository.ts";

const contract = JSON.stringify({
  config: { STRIPE_API_KEY: { isSensitive: true } },
  overrideKeys: [],
  sources: [],
});

/** Everything that `mze dev` asks works, so a test only says what the applications do. */
const programs = (
  application: (
    name: "medusa" | "storefront",
  ) => string | Effect.Effect<string, Program.Error> = () => "",
) =>
  Fakes.programs(({ command, directory }) => {
    if (command === "portless --version") {
      return "portless 0.15.5\n";
    }
    if (command.startsWith("docker compose ps")) {
      return Fakes.containers();
    }
    if (command.startsWith("varlock")) {
      return contract;
    }
    if (!command.startsWith("portless")) {
      return "";
    }
    return application(directory === "apps/medusa" ? "medusa" : "storefront");
  });

const start = (target: Dev.Target, fake = programs(), output = Fakes.output()) =>
  Effect.flip(Dev.run(target)).pipe(
    Effect.provide(
      Layer.mergeAll(fake.layer, output.layer, Repository.layer).pipe(
        Layer.provideMerge(NodeServices.layer),
      ),
    ),
    Fakes.withEnv({}),
  );

it.effect("starts only the Storefront, with the ports of this worktree", () =>
  Effect.gen(function* () {
    const fake = programs();
    yield* start("storefront", fake);
    const calls = yield* fake.calls;
    expect(calls.at(-1)).toEqual({
      command: "portless run --name storefront.mze-store vp dev",
      directory: "apps/storefront",
      env: Fakes.serviceEnvironment,
    });
    expect(calls.some(({ directory }) => directory === "apps/medusa")).toBe(false);
  }),
);

it.effect.each([
  { exitCode: 23, response: Effect.fail(Fakes.commandFailed({ exitCode: 23 })) },
  // A development process that ends well has still stopped.
  { exitCode: 1, response: "" },
])("names the process that stopped, with exit code $exitCode", ({ exitCode, response }) =>
  Effect.gen(function* () {
    const error = yield* start(
      "storefront",
      programs(() => response),
    );
    expect(error).toMatchObject({ _tag: "DevelopmentStopped", process: "Storefront" });
    expect(Runtime.getErrorExitCode(error)).toBe(exitCode);
  }),
);

it.effect("stops Medusa when the Storefront stops, and says that payments are off", () =>
  Effect.gen(function* () {
    const medusaStarted = yield* Deferred.make<void>();
    const medusaStopped = yield* Deferred.make<void>();
    const output = Fakes.output();
    const error = yield* start(
      "all",
      programs((name) =>
        name === "storefront"
          ? Deferred.await(medusaStarted).pipe(
              Effect.andThen(Effect.fail(Fakes.commandFailed({ exitCode: 23 }))),
            )
          : Deferred.succeed(medusaStarted, undefined).pipe(
              Effect.andThen(Effect.never),
              Effect.onInterrupt(() => Deferred.succeed(medusaStopped, undefined)),
            ),
      ),
      output,
    );

    expect(error).toMatchObject({ exitCode: 23, process: "Storefront" });
    expect(yield* Deferred.isDone(medusaStopped)).toBe(true);
    expect(yield* output.events).toMatchObject([
      { _tag: "Note", message: expect.stringContaining("mze env set STRIPE_API_KEY") },
    ]);
  }),
);

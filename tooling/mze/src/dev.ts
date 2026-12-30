import { Effect, Path, Schema } from "effect";

import { ChildCommand } from "./child-command.ts";
import { Environment } from "./environment.ts";
import { Output } from "./output.ts";
import { Portless } from "./portless.ts";
import { Services } from "./services.ts";

export type Target = "all" | "storefront";

export class UnsupportedPlatform extends Schema.TaggedError<
  UnsupportedPlatform,
  { readonly brand: unique symbol }
>()("UnsupportedPlatform", {
  exitCode: Schema.Int,
  platform: Schema.String,
}) {}

export class DevelopmentProcessExited extends Schema.TaggedError<
  DevelopmentProcessExited,
  { readonly brand: unique symbol }
>()("DevelopmentProcessExited", {
  exitCode: Schema.Int,
  process: Schema.String,
}) {}

/** Say that payments are off, and how to turn them on, instead of a failed start. */
const announcePayments = (cwd: string) =>
  Effect.gen(function* () {
    const items = yield* Environment.inspect(cwd, "medusa");
    if (!items.some((item) => item.name === "STRIPE_API_KEY" && item.origin === "unset")) return;

    const output = yield* Output.Service;
    yield* output.write({
      command: "dev",
      data: {
        message:
          "Payments are off because there is no Stripe key. Add a test key with `bun run mze env set STRIPE_API_KEY`.",
      },
      event: "message",
      stream: "stdout",
    });
  });

const supervise = <R>(process: string, effect: Effect.Effect<void, Portless.Error, R>) =>
  effect.pipe(
    Effect.catchTag("CommandFailed", (error) =>
      Effect.fail(
        new DevelopmentProcessExited({
          exitCode: error.exitCode,
          process,
        }),
      ),
    ),
    Effect.andThen(Effect.fail(new DevelopmentProcessExited({ exitCode: 1, process }))),
  );

export const run = (options: {
  readonly cwd: string;
  readonly platform: string;
  readonly target: Target;
}) =>
  Effect.gen(function* () {
    if (options.platform !== "darwin" && options.platform !== "linux") {
      return yield* new UnsupportedPlatform({ exitCode: 1, platform: options.platform });
    }

    const commands = yield* ChildCommand.Service;
    const path = yield* Path.Path;

    yield* Portless.checkVersion;
    const environment = yield* Services.start(options.cwd);
    yield* commands.run({
      executable: "vp",
      // design-tokens has to be here, not only in the dependency graph: it
      // generates theme.css, and the Storefront's stylesheet imports that file
      // rather than the package's TypeScript.
      arguments: [
        "run",
        "--filter",
        "@mze-store/territory",
        "--filter",
        "@mze-store/design-tokens",
        "build",
      ],
      cwd: options.cwd,
    });

    const storefront = supervise(
      "Storefront",
      commands.run({
        executable: "portless",
        arguments: ["run", "--name", "storefront.mze-store", "vp", "dev"],
        cwd: path.join(options.cwd, "apps/storefront"),
        environment,
      }),
    );

    if (options.target === "storefront") {
      return yield* storefront;
    }

    yield* announcePayments(options.cwd);

    const medusa = supervise(
      "Medusa",
      Portless.runMedusa({
        cwd: path.join(options.cwd, "apps/medusa"),
        environment,
      }),
    );

    yield* Effect.all([storefront, medusa], {
      concurrency: "unbounded",
      discard: true,
    });
  });

export * as Dev from "./dev.ts";

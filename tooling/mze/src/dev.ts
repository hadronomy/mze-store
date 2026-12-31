import { Effect, Runtime, Schema } from "effect";

import { Environment } from "./environment.ts";
import { Output } from "./output.ts";
import { Portless } from "./portless.ts";
import { Services } from "./services.ts";
import { Tasks } from "./tasks.ts";
import { Toolchain } from "./toolchain.ts";

export type Target = "all" | "storefront";

export class DevelopmentStopped extends Schema.TaggedError<
  DevelopmentStopped,
  { readonly brand: unique symbol }
>()("DevelopmentStopped", { exitCode: Schema.Int, process: Schema.String }) {
  override readonly [Runtime.errorExitCode] = this.exitCode;
  override get message() {
    return `${this.process} stopped, and \`mze dev\` cannot continue without it`;
  }
}

/** Says that payments are off, and how to turn them on, instead of a failed start. */
const announcePayments = Effect.gen(function* () {
  const variables = yield* Environment.inspect("medusa");
  const isOff = variables.some(
    ({ name, source }) => name === "STRIPE_API_KEY" && Environment.Source.guards.Unset(source),
  );
  if (!isOff) {
    return;
  }
  const output = yield* Output.Service;
  yield* output.emit(
    Output.Note.make({
      message:
        "Payments are off because there is no Stripe key. Add a test key with `bun run mze env set STRIPE_API_KEY`.",
    }),
  );
});

/** A development process has no good end, so each end is a failure of `mze dev`. */
const forever = <E, R>(process: string, program: Effect.Effect<void, E, R>) =>
  Effect.andThen(program, Effect.fail(new DevelopmentStopped({ exitCode: 1, process })));

const named =
  (process: string) =>
  ({ exitCode }: { readonly exitCode: number }) =>
    Effect.fail(new DevelopmentStopped({ exitCode, process }));

/** Runs the applications until one of them stops, and then stops the others. */
export const run = Effect.fn("Dev.run")(function* (target: Target) {
  yield* Toolchain.check("portless");
  const environment = yield* Services.environment;
  // The Storefront stylesheet imports the generated theme.css of design-tokens
  // and not its TypeScript, so the dependency graph alone does not build it.
  yield* Tasks.vp.run`--filter @mze-store/territory --filter @mze-store/design-tokens build`;

  const storefront = forever("Storefront", Portless.storefront(environment)).pipe(
    Effect.catchTag("CommandFailed", named("Storefront")),
  );
  if (target === "storefront") {
    return yield* storefront;
  }

  yield* announcePayments;
  const medusa = forever("Medusa", Portless.medusa(environment)).pipe(
    Effect.catchTag("CommandFailed", named("Medusa")),
  );
  return yield* Effect.all([storefront, medusa], { concurrency: "unbounded", discard: true });
});

export * as Dev from "./dev.ts";

import { Array, Effect, Runtime, Schema } from "effect";

import { Output } from "./output.ts";
import { Portless } from "./portless.ts";
import { Services } from "./services.ts";
import { StandIns } from "./stand-ins.ts";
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

/** Starts what the developer has no key for, says how to use it, and tells each application. */
const startStandIns = Effect.gen(function* () {
  const needs = yield* Effect.all(
    { medusa: StandIns.neededBy("medusa"), storefront: StandIns.neededBy("storefront") },
    { concurrency: "unbounded" },
  );
  const names = Array.dedupe([...needs.medusa, ...needs.storefront]);
  if (names.length > 0) {
    const standIns = yield* StandIns.Service;
    yield* Effect.forEach(names, standIns.start, { concurrency: "unbounded", discard: true });
    const output = yield* Output.Service;
    const which = names.map((name) => StandIns.titles[name]).join(" and ");
    yield* output.emit(
      Output.Note.make({
        message: [
          `${which} ${names.length === 1 ? "runs" : "run"} on this computer, so no money moves and no email leaves.`,
          "Place a sample Order with `bun run mze buy`.",
          ...(names.includes("resend") ? [`Read the emails at ${StandIns.INBOX}.`] : []),
        ].join(" "),
      }),
    );
  }
  return {
    medusa: yield* StandIns.environment(needs.medusa),
    storefront: yield* StandIns.environment(needs.storefront),
  };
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

  const storefront = (env: Services.Environment) =>
    forever("Storefront", Portless.storefront(env)).pipe(
      Effect.catchTag("CommandFailed", named("Storefront")),
    );
  // Many worktrees can each run a Storefront, and the ports of the stand-ins are
  // fixed. A Storefront alone writes its emails in the log.
  if (target === "storefront") {
    return yield* storefront(environment);
  }

  const standIns = yield* startStandIns;
  const medusa = forever(
    "Medusa",
    Portless.medusa({
      ...environment,
      ...standIns.medusa,
      // The Account service runs in the Storefront, and Medusa reads its public keys.
      ACCOUNT_SERVICE_URL: (yield* Portless.storefrontUrl).trim(),
    }),
  ).pipe(Effect.catchTag("CommandFailed", named("Medusa")));
  return yield* Effect.all([storefront({ ...environment, ...standIns.storefront }), medusa], {
    concurrency: "unbounded",
    discard: true,
  });
}, Effect.scoped);

export * as Dev from "./dev.ts";

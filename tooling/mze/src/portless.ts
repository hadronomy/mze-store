import { Effect, Option, Runtime, Schema } from "effect";

import { help } from "./problem.ts";
import { Program } from "./program.ts";
import type { Services } from "./services.ts";

/** Every worktree shares this address, so one Medusa can use it at a time. */
const MEDUSA_HOST = "medusa.mze-store.localhost";

export class MedusaRouteTaken extends Schema.TaggedError<
  MedusaRouteTaken,
  { readonly brand: unique symbol }
>()("MedusaRouteTaken", { owner: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 1;
  override get message() {
    return `${this.owner} already uses ${MEDUSA_HOST}`;
  }
  override get [help]() {
    return "Run `bun run mze dev storefront` for a Storefront alone, or stop the other process. Do not use `--force`.";
  }
}

/** Fails if another process has the shared Medusa address. */
export const checkMedusaRoute = Effect.gen(function* () {
  const routes = yield* Program.read`portless list`;
  const route = Option.fromUndefinedOr(
    routes.split("\n").find((line) => line.includes(`://${MEDUSA_HOST}`)),
  );
  if (Option.isSome(route)) {
    const owner = route.value.match(/\bpid \d+|\balias\b/)?.[0] ?? "Another process";
    return yield* new MedusaRouteTaken({ owner });
  }
}).pipe(Effect.withSpan("Portless.checkMedusaRoute"));

type MedusaEnvironment = Services.Environment & Readonly<Record<"ACCOUNT_SERVICE_URL", string>>;

export const medusa = (env: MedusaEnvironment) =>
  Program.at({ directory: "apps/medusa", env }).run`portless medusa.mze-store medusa develop`.pipe(
    Effect.catchTag("CommandFailed", (error) =>
      Effect.fail(
        `${error.stdout}\n${error.stderr}`.includes(`"${MEDUSA_HOST}" is already registered`)
          ? new MedusaRouteTaken({ owner: "Another process" })
          : error,
      ),
    ),
  );

export const storefront = (env: Services.Environment) =>
  Program.at({ directory: "apps/storefront", env })
    .run`portless run --name storefront.mze-store vp dev`;

/** Each worktree has its own Storefront, and only Portless knows the label in its address. */
export const storefrontUrl = Program.read`portless get storefront.mze-store`;

export * as Portless from "./portless.ts";

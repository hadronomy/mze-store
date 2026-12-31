import { Effect, Runtime, Schema } from "effect";

import { help } from "./problem.ts";
import { Program } from "./program.ts";
import { Services } from "./services.ts";

export class DataLossNotAccepted extends Schema.TaggedError<
  DataLossNotAccepted,
  { readonly brand: unique symbol }
>()("DataLossNotAccepted", {}) {
  override readonly [Runtime.errorExitCode] = 2;
  override get message() {
    return "`db push` can delete data, so it needs your consent";
  }
  override get [help]() {
    return "Run `bun run mze db push --accept-data-loss`.";
  }
}

export type Operation = "generate" | "migrate" | "studio";

const drizzle = (operation: Operation | "push", flags: ReadonlyArray<string> = []) =>
  Effect.gen(function* () {
    const { run } = Program.at({ env: yield* Services.environment });
    yield* run`vp run --filter @mze-store/db ${`db:${operation}`} ${flags}`;
  }).pipe(Effect.withSpan("Database.drizzle", { attributes: { operation } }));

export const run = (operation: Operation) => drizzle(operation);

/** Drizzle cannot ask here, so the flag is the consent and `--force` passes it on. */
export const push = Effect.fn("Database.push")(function* (options: {
  readonly acceptDataLoss: boolean;
}) {
  if (!options.acceptDataLoss) {
    return yield* new DataLossNotAccepted();
  }
  return yield* drizzle("push", ["--force"]);
});

export * as Database from "./database.ts";

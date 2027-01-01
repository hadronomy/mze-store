import { Effect } from "effect";

import { Output } from "./output.ts";
import { Program } from "./program.ts";
import { Services } from "./services.ts";
import { StandIns } from "./stand-ins.ts";

/**
 * Places a sample Order, as a guest who pays. It needs the services and the
 * stand-ins of a running `mze dev`.
 */
export const run = Effect.gen(function* () {
  const names = yield* StandIns.neededBy("medusa");
  const standIns = yield* StandIns.Service;
  yield* Effect.forEach(names, standIns.find, { concurrency: "unbounded", discard: true });
  const env = { ...(yield* Services.connection), ...(yield* StandIns.environment(names)) };
  yield* Program.at({ directory: "apps/medusa", env })
    .run`varlock run -- medusa exec ./src/scripts/buy.ts`;
  if (names.includes("resend")) {
    const output = yield* Output.Service;
    yield* output.emit(Output.Note.make({ message: `Read the email at ${StandIns.INBOX}.` }));
  }
}).pipe(Effect.withSpan("Buy.run"));

export * as Buy from "./buy.ts";

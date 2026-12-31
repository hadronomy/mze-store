import { Effect } from "effect";

import { Program } from "./program.ts";
import { Toolchain } from "./toolchain.ts";

/**
 * Prepares a checkout. It asks nothing and is safe to repeat, so an agent, a CI
 * job and a person all run the same command.
 */
export const run = Effect.gen(function* () {
  yield* Toolchain.check("node");
  yield* Toolchain.check("bun");
  yield* Program.read`docker --version`;
  // No env files to write: each `.env.schema` carries its development values.
  yield* Program.run`vp hooks enable`;
}).pipe(Effect.withSpan("Setup.run"));

export * as Setup from "./setup.ts";

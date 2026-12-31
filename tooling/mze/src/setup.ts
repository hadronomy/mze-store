import { Effect, Schema } from "effect";

import { ChildCommand } from "./child-command.ts";

const NODE_VERSION = "26.15.1";
const BUN_VERSION = "1.5.0";

export class ToolVersionMismatch extends Schema.TaggedError<
  ToolVersionMismatch,
  { readonly brand: unique symbol }
>()("ToolVersionMismatch", {
  exitCode: Schema.Int,
  found: Schema.String,
  required: Schema.String,
  tool: Schema.String,
}) {}

const assertVersion = (tool: string, found: string, required: string) =>
  found === required
    ? Effect.void
    : Effect.fail(new ToolVersionMismatch({ exitCode: 1, found, required, tool }));

const verifyTools = (nodeVersion: string) =>
  Effect.gen(function* () {
    const commands = yield* ChildCommand.Service;

    yield* assertVersion("Node", nodeVersion, NODE_VERSION);
    const bun = yield* commands.capture({ executable: "bun", arguments: ["--version"] });
    yield* assertVersion("Bun", bun.stdout.trim(), BUN_VERSION);
    yield* commands.capture({ executable: "docker", arguments: ["--version"] });
  });

/**
 * Prepare a checkout. It asks nothing and is safe to repeat, so an agent, a CI
 * job and a person all run the same command.
 */
export const run = (options: { readonly cwd: string; readonly nodeVersion: string }) =>
  Effect.gen(function* () {
    const commands = yield* ChildCommand.Service;

    yield* verifyTools(options.nodeVersion);

    // No env files to write: each `.env.schema` carries its development values.
    yield* commands.run({ executable: "vp", arguments: ["hooks", "enable"], cwd: options.cwd });
  });

export * as Setup from "./setup.ts";

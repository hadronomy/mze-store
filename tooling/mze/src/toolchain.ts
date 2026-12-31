import { Effect, Runtime, Schema } from "effect";

import { Host } from "./host.ts";
import { help } from "./problem.ts";
import { Program } from "./program.ts";

/** The exact versions that this repository uses. Keep `node` and `bun` equal to `mise.toml`. */
export const tools = {
  node: { install: "mise install", version: "26.15.1" },
  bun: { install: "mise install", version: "1.5.0" },
  portless: { install: "bun add --global portless@0.15.5", version: "0.15.5" },
} as const;
export type Tool = keyof typeof tools;

const VERSION = /\b\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b/;

export class ToolMismatch extends Schema.TaggedError<
  ToolMismatch,
  { readonly brand: unique symbol }
>()("ToolMismatch", {
  tool: Schema.Literals(["node", "bun", "portless"] satisfies ReadonlyArray<Tool>),
  /** Omitted when the tool is not installed. */
  found: Schema.optionalKey(Schema.String),
}) {
  override readonly [Runtime.errorExitCode] = 1;
  override get message() {
    const required = `${this.tool} ${tools[this.tool].version} is required`;
    return `${required}, and ${this.found === undefined ? "it is not installed" : `${this.found} is installed`}`;
  }
  override get [help]() {
    return `Run \`${tools[this.tool].install}\`.`;
  }
}

/** The version in what a program prints, or all of it when there is none. */
export const versionIn = (text: string): string => text.match(VERSION)?.[0] ?? text.trim();

/** Checks one tool, and gives its version. */
export const check = Effect.fn("Toolchain.check")(function* (tool: Tool) {
  const found =
    tool === "node"
      ? (yield* Host).node
      : yield* Program.read`${tool} --version`.pipe(
          Effect.map(versionIn),
          Effect.catchTag("ExecutableMissing", () => Effect.fail(new ToolMismatch({ tool }))),
        );
  return found === tools[tool].version ? found : yield* new ToolMismatch({ found, tool });
});

export * as Toolchain from "./toolchain.ts";

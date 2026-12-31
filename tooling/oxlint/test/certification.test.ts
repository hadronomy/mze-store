import { expect, it } from "@effect/vitest";
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { Schema } from "effect";

const toolchain = Schema.fromJsonString(
  Schema.Struct({
    nodes: Schema.Array(
      Schema.Struct({ name: Schema.String, version: Schema.optionalKey(Schema.String) }),
    ),
  }),
);

it("uses the same Oxlint version for the host and the plugin types", async () => {
  const cwd = resolve(import.meta.dirname, "../../..");
  const { stdout } = await promisify(execFile)(
    resolve(cwd, "node_modules/.bin/vp"),
    ["toolchain", "--json"],
    { cwd },
  );
  const { nodes } = Schema.decodeUnknownSync(toolchain)(stdout);
  const manifest = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));
  const plugins = Schema.decodeUnknownSync(manifest)(
    await readFile(
      resolve(import.meta.dirname, "../node_modules/@oxlint/plugins/package.json"),
      "utf8",
    ),
  );
  expect(nodes.find((node) => node.name === "oxlint")?.version).toBe(plugins.version);
});

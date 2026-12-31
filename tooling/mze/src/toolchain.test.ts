import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Layer } from "effect";

import { Fakes } from "./fakes.ts";
import { Host } from "./host.ts";
import { help } from "./problem.ts";
import { Program } from "./program.ts";
import { Repository } from "./repository.ts";
import { Toolchain } from "./toolchain.ts";

const prints = (text: string) => Fakes.programs(() => text).layer;

it.effect("finds the version in what a tool prints", () =>
  Effect.gen(function* () {
    expect(yield* Toolchain.check("portless")).toBe("0.15.5");
  }).pipe(Effect.provide(prints("portless 0.15.5\n"))),
);

it.effect("rejects another version, and says how to get the right one", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(Toolchain.check("portless"));
    expect(error.message).toBe("portless 0.15.5 is required, and 0.15.4 is installed");
    expect(error[help]).toBe("Run `bun add --global portless@0.15.5`.");
  }).pipe(Effect.provide(prints("portless 0.15.4\n"))),
);

it.effect("tells a missing tool from a wrong one", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(Toolchain.check("bun"));
    expect(error.message).toBe("bun 1.5.0 is required, and it is not installed");
  }).pipe(
    Effect.provide(
      Fakes.programs(() => Effect.fail(new Program.ExecutableMissing({ executable: "bun" }))).layer,
    ),
  ),
);

it.effect("asks this process for the version of Node", () =>
  Effect.gen(function* () {
    expect(yield* Effect.flip(Toolchain.check("node"))).toMatchObject({ found: "24.0.0" });
  }).pipe(
    Effect.provideService(Host, { node: "24.0.0", platform: "linux" }),
    Effect.provide(Fakes.programs(() => Effect.die("no program was expected")).layer),
  ),
);

it.effect("requires the versions that mise installs", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const repository = yield* Repository.Service;
    const mise = yield* fs.readFileString(repository.resolve("mise.toml"));
    for (const tool of ["node", "bun"] as const) {
      expect(mise).toContain(`${tool} = "${Toolchain.tools[tool].version}"`);
    }
  }).pipe(Effect.provide(Layer.provideMerge(Repository.layer, NodeServices.layer))),
);

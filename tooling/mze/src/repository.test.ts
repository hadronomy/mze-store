import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Layer } from "effect";

import { Repository } from "./repository.ts";

it.effect("finds the root of the checkout, whatever directory the caller is in", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const repository = yield* Repository.Service;
    expect(yield* fs.exists(repository.resolve("tooling/mze/src/main.ts"))).toBe(true);
    expect(repository.resolve("apps", "medusa")).toBe(`${repository.root}/apps/medusa`);
  }).pipe(Effect.provide(Layer.provideMerge(Repository.layer, NodeServices.layer))),
);

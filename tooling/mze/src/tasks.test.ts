import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { Fakes } from "./fakes.ts";
import { Run } from "./run.ts";
import { Tasks } from "./tasks.ts";

const names = (plan: { readonly phases: ReadonlyArray<{ readonly name: string }> }) =>
  plan.phases.map(({ name }) => name);

it("shows the rows in the order of the work", () => {
  expect(names(Tasks.build)).toEqual(["oxlint plugin", "packages", "apps"]);
  expect(names(Tasks.check)).toEqual([
    "oxlint plugin",
    "packages",
    "tooling types",
    "package types",
    "app types",
    "format and lint",
  ]);
  expect(names(Tasks.lint)).toEqual(["oxlint plugin", "packages", "lint"]);
});

it("makes each phase wait only for what it reads", () => {
  const needs = Object.fromEntries(
    [...Tasks.build.phases, ...Tasks.check.phases].map((phase) => [
      phase.name,
      phase.needs.map(({ name }) => name),
    ]),
  );
  expect(needs).toMatchObject({
    apps: ["packages"],
    // Medusa replaces its generated declarations during its type check.
    "format and lint": ["oxlint plugin", "app types"],
    packages: [],
  });
});

it.effect("asks Vite+ for one block of output for each task", () => {
  const programs = Fakes.programs();
  const output = Fakes.output();
  return Effect.gen(function* () {
    yield* Run.plan("build", Tasks.build, { verbose: false });
    expect((yield* programs.commands).toSorted()).toEqual([
      "vp run --log grouped --filter './apps/*' build",
      "vp run --log grouped --filter './packages/*' build",
      "vp run --log grouped --filter @mze-store/oxlint build",
    ]);
  }).pipe(Effect.provide(Layer.mergeAll(programs.layer, output.layer)));
});

it.effect("never builds the applications after the packages fail", () => {
  const output = Fakes.output();
  const programs = Fakes.programs(({ command }) =>
    command.includes("./packages/*") ? Effect.fail(Fakes.commandFailed()) : "",
  );
  return Effect.gen(function* () {
    yield* Effect.flip(Run.plan("build", Tasks.build, { verbose: false }));
    const progress = (yield* output.events).flatMap((event) =>
      event._tag === "Phase" ? [event.progress] : [],
    );
    expect(progress).toContainEqual(expect.objectContaining({ _tag: "Failed", phase: "packages" }));
    expect(progress).toContainEqual({ _tag: "Skipped", phase: "apps" });
    expect((yield* programs.commands).some((command) => command.includes("./apps/*"))).toBe(false);
  }).pipe(Effect.provide(Layer.mergeAll(programs.layer, output.layer)));
});

it.effect("gives the workspace and Medusa tests the services of this worktree", () => {
  const programs = Fakes.programs(({ command }) =>
    command.startsWith("docker compose ps") ? Fakes.containers() : "",
  );
  return Effect.gen(function* () {
    yield* Tasks.testWorkspace;
    expect((yield* programs.calls).slice(-2)).toEqual([
      { command: "vp test", directory: ".", env: Fakes.serviceEnvironment },
      { command: "vp run --filter medusa test", directory: ".", env: Fakes.serviceEnvironment },
    ]);
  }).pipe(Effect.provide(programs.layer), Fakes.withEnv({}));
});

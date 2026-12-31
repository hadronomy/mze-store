import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, FileSystem, Layer } from "effect";

import { Doctor } from "./doctor.ts";
import { Fakes } from "./fakes.ts";
import { Host } from "./host.ts";
import { Program } from "./program.ts";
import { Repository } from "./repository.ts";
import { Toolchain } from "./toolchain.ts";
import { View } from "./view.ts";

type Response = string | Effect.Effect<string, Program.Error>;

/** Runs the doctor in a healthy checkout, apart from the given answers. */
const diagnose = (
  answers: Readonly<Record<string, Response>> = {},
  options: { readonly hook?: boolean } = {},
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "mze-doctor-test-" });
    if (options.hook !== false) {
      yield* fs.writeFileString(`${root}/pre-commit`, "vp staged\n");
    }

    const healthy = {
      "bun --version": "1.5.0\n",
      "docker --version": "Docker version 29.4.0, build 9d7ad9f\n",
      "docker compose ps --format json postgres redis": Fakes.containers(),
      "git rev-parse --git-path hooks/pre-commit": "pre-commit\n",
      "portless --version": "portless 0.15.5\n",
      "portless doctor": "ok\n",
      "portless list": "No active routes.\n",
      "varlock load --agent --format json-full": contract(),
    };
    const responses = new Map<string, Response>(Object.entries({ ...healthy, ...answers }));
    const programs = Fakes.programs(({ command }) => {
      return responses.get(command) ?? Effect.die(`${command} was not expected`);
    });
    return yield* Doctor.run.pipe(
      Effect.provide(Layer.mergeAll(programs.layer, Repository.at(root))),
      Effect.provideService(Host, { node: Toolchain.tools.node.version, platform: "linux" }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

const contract = (problem?: string) =>
  JSON.stringify({
    config: { ITEM: { isSensitive: false } },
    errors: problem === undefined ? {} : { configItems: { ITEM: problem } },
    overrideKeys: [],
    sources: [],
  });

const faults = (checks: ReadonlyArray<Doctor.Check>) =>
  checks.flatMap(({ finding, name }) =>
    finding._tag === "Failed" ? [{ help: finding.help, name, reason: finding.reason }] : [],
  );

it.effect("passes in a healthy checkout, and shows what it found", () =>
  Effect.gen(function* () {
    const checks = yield* diagnose();
    expect(faults(checks)).toEqual([]);
    yield* View.outcome(Doctor.view, checks, 0).verdict;
    expect(checks).toContainEqual({
      finding: { _tag: "Passed", fact: "29.4.0" },
      group: "tools",
      name: "docker",
    });
  }),
);

it.effect("rejects services that are not healthy", () =>
  Effect.gen(function* () {
    const checks = yield* diagnose({
      "docker compose ps --format json postgres redis": Fakes.containers({ redis: "starting" }),
    });
    expect(faults(checks)).toEqual([
      {
        help: "Run `bun run mze services start`.",
        name: "containers",
        reason: "postgres: port 41001, redis: starting",
      },
    ]);
  }),
);

it.effect("reports a worktree where Git skips the pre-commit hook", () =>
  Effect.gen(function* () {
    const checks = yield* diagnose({}, { hook: false });
    expect(faults(checks)).toMatchObject([{ help: "Run `bun run mze setup`.", name: "git hooks" }]);
  }),
);

it.effect("reports the variable that breaks an environment contract", () =>
  Effect.gen(function* () {
    const checks = yield* diagnose({
      "varlock load --agent --format json-full": contract("Value is required"),
    });
    const reason = "ITEM: Value is required";
    expect(faults(checks)).toMatchObject([
      { name: "storefront environment", reason },
      { name: "medusa environment", reason },
    ]);
  }),
);

it.effect("gives each probe of a missing Portless the same reason", () =>
  Effect.gen(function* () {
    const checks = yield* diagnose({
      "portless --version": Effect.fail(new Program.ExecutableMissing({ executable: "portless" })),
    });
    const found = faults(checks);
    expect(found.map(({ name }) => name)).toEqual([
      "portless",
      "portless routes",
      "medusa address",
    ]);
    expect(new Set(found.map(({ reason }) => reason)).size).toBe(1);
  }),
);

it.effect("shows what a failed program said", () =>
  Effect.gen(function* () {
    const checks = yield* diagnose({
      "bun --version": Effect.fail(
        Fakes.commandFailed({ command: "bun --version", exitCode: 9, isShown: false, stderr: "x" }),
      ),
    });
    expect(faults(checks)).toEqual([
      { help: undefined, name: "bun", reason: "`bun --version` stopped with code 9\nx" },
    ]);
  }),
);

it.effect("stays interruptible while it runs the probes", () =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(diagnose({ "bun --version": Effect.interrupt }));
    expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
  }),
);

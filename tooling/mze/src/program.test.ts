import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, Fiber, FileSystem, Layer, Path, Redacted, Runtime, Schedule } from "effect";

import { Fakes } from "./fakes.ts";
import { Program } from "./program.ts";
import { Repository } from "./repository.ts";

const node = Program.within`${process.execPath}`;

const live = (output = Fakes.output().layer) =>
  Program.layer.pipe(
    Layer.provide(output),
    Layer.provide(Repository.layer),
    Layer.provideMerge(NodeServices.layer),
  );

const waitUntil = <E, R>(condition: Effect.Effect<boolean, E, R>) =>
  condition.pipe(
    Effect.filterOrFail((isReady) => isReady),
    Effect.retry({ schedule: Schedule.spaced("20 millis"), times: 250 }),
  );

it.effect("keeps each value as one argument, and an array as one for each element", () =>
  Effect.gen(function* () {
    const programs = Fakes.programs();
    const vp = Program.within`vp run`;
    yield* vp.run`--filter ${"./packages/*"} ${["a b", "$HOME"]} ${[]}`.pipe(
      Effect.provide(programs.layer),
    );
    expect(yield* programs.commands).toEqual(["vp run --filter './packages/*' 'a b' '$HOME'"]);
  }),
);

it.live("gives a secret to the program, and hides it from everything else", () =>
  Effect.gen(function* () {
    const secret = Redacted.make("private-value");
    const read = node.read`-p ${"process.argv[1].length"} ${secret}`;
    expect(yield* read).toBe("13");
    const error = yield* Effect.flip(node.read`-e ${"process.exit(3)"} ${secret}`);
    expect(error.message).toContain("<redacted>");
    expect(error.message).not.toContain("private-value");
  }).pipe(Effect.provide(live())),
);

it("refuses shell syntax when it reads the template", () => {
  expect(() => Program.run`vp run --filter ./packages/* build`).toThrow();
  expect(() => Program.run`vp lint | cat`).toThrow();
});

it.effect("adds to the environment, and does not change the programs it came from", () =>
  Effect.gen(function* () {
    const programs = Fakes.programs();
    const base = Program.at({ env: { A: "1" } });
    const medusa = base.at({ directory: "apps/medusa", env: { B: "2" } });
    yield* Effect.andThen(medusa.run`a`, base.run`b`).pipe(Effect.provide(programs.layer));
    expect(yield* programs.calls).toEqual([
      { command: "a", directory: "apps/medusa", env: { A: "1", B: "2" } },
      { command: "b", directory: ".", env: { A: "1" } },
    ]);
    const refused = () => {
      // @ts-expect-error No program starts in this directory.
      Program.at({ directory: "apps/nope" });
    };
    expect(refused).toBeTypeOf("function");
  }),
);

it.live("reads stdout without its last line break", () =>
  Effect.gen(function* () {
    const script = String.raw`process.stdout.write("ready\n"); process.stderr.write("warning\n")`;
    expect(yield* node.read`-e ${script}`).toBe("ready");
  }).pipe(Effect.provide(live())),
);

it.live("shows output as it arrives, and keeps the exact exit code", () => {
  const output = Fakes.output();
  return Effect.gen(function* () {
    const script = String.raw`process.stdout.write("before failure\n"); process.stderr.write("bad input\n"); process.exit(23)`;
    const error = yield* Effect.flip(node.run`-e ${script}`);

    expect(error).toMatchObject({
      _tag: "CommandFailed",
      stderr: "bad input\n",
      stdout: "before failure\n",
    });
    expect(Runtime.getErrorExitCode(error)).toBe(23);
    expect(yield* output.events).toContainEqual({
      _tag: "Child",
      program: process.execPath,
      stream: "stderr",
      text: "bad input\n",
    });
  }).pipe(Effect.provide(live(output.layer)));
});

it.live("keeps the end of stderr when a signal stops a program", () =>
  Effect.gen(function* () {
    const script = 'process.stderr.write("stopping", () => process.kill(process.pid, "SIGTERM"))';
    expect(yield* Effect.flip(node.read`-e ${script}`)).toMatchObject({
      _tag: "CommandFailed",
      exitCode: 143,
      stderr: "stopping",
    });
  }).pipe(Effect.provide(live())),
);

it.live("reports a missing executable with exit code 127", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(Program.run`mze-command-that-does-not-exist`);
    expect(error._tag).toBe("ExecutableMissing");
    expect(Runtime.getErrorExitCode(error)).toBe(127);
  }).pipe(Effect.provide(live())),
);

it.live("stops the whole process group on interruption", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: "mze-process-test-" });
    const env = {
      MZE_PID_FILE: path.join(directory, `grandchild-;'"$&.pid`),
      MZE_SIGNAL_FILE: path.join(directory, `signal-;'"$&.txt`),
    };
    const script = [
      'const { spawn } = require("node:child_process")',
      'const { writeFileSync } = require("node:fs")',
      "const { MZE_PID_FILE, MZE_SIGNAL_FILE } = process.env",
      `const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" })`,
      'process.on("SIGTERM", () => { writeFileSync(MZE_SIGNAL_FILE, "SIGTERM"); process.exit(0) })',
      "writeFileSync(MZE_PID_FILE, String(child.pid))",
      "setInterval(() => {}, 1000)",
    ].join(";");
    const fiber = yield* node.at({ env }).run`-e ${script}`.pipe(Effect.forkChild);

    yield* waitUntil(fs.exists(env.MZE_PID_FILE));
    const grandchild = Number((yield* fs.readFileString(env.MZE_PID_FILE)).trim());
    yield* Fiber.interrupt(fiber);
    yield* waitUntil(fs.exists(env.MZE_SIGNAL_FILE));
    yield* waitUntil(
      Effect.sync(() => {
        try {
          process.kill(grandchild, 0);
          return false;
        } catch {
          return true;
        }
      }),
    );
    expect(yield* fs.readFileString(env.MZE_SIGNAL_FILE)).toBe("SIGTERM");
  }).pipe(Effect.scoped, Effect.provide(live())),
);

import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Layer, Path, Schedule, Schema } from "effect";

import { Doctor } from "./doctor.ts";
import { Fakes } from "./fakes.ts";
import { Output } from "./output.ts";
import { Program } from "./program.ts";
import { Repository } from "./repository.ts";

const mze = Program.within`${process.execPath} tooling/mze/src/main.ts`;

const live = Program.layer.pipe(
  Layer.provide(Layer.mergeAll(Fakes.output().layer, Repository.layer)),
  Layer.provideMerge(NodeServices.layer),
);

const decodeEnvelope = Schema.decodeSync(Schema.fromJsonString(Output.Envelope));
const events = (ndjson: string) =>
  ndjson
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => decodeEnvelope(line).event);

const failure = <R>(program: Effect.Effect<string, Program.Error, R>) =>
  Effect.flip(program).pipe(
    Effect.filterOrElse((error) => error._tag === "CommandFailed", Effect.die),
  );

/** Puts shell scripts in front of the real programs. */
const withExecutables = Effect.fnUntraced(function* (scripts: Readonly<Record<string, string>>) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "mze-cli-test-" });
  for (const [name, script] of Object.entries(scripts)) {
    yield* fs.writeFileString(path.join(directory, name), `#!/bin/sh\n${script}\n`);
    yield* fs.chmod(path.join(directory, name), 0o755);
  }
  return { directory, env: { PATH: `${directory}:${process.env["PATH"] ?? ""}` } };
});

it.live("prints help and succeeds when no command is given", () =>
  Effect.gen(function* () {
    const help = yield* mze.read``;
    expect(help).toContain("mze <subcommand> [flags]");
    expect(help).toContain("services");
  }).pipe(Effect.provide(live)),
);

it.live("gives help and the version as events in JSON mode", () =>
  Effect.gen(function* () {
    const usage = [{ _tag: "Note", message: expect.stringContaining("mze <subcommand> [flags]") }];
    expect(events(yield* mze.read`--json`)).toEqual(usage);
    expect(events(yield* mze.read`--json --help`)).toEqual(usage);
    expect(events(yield* mze.read`--json --version`)).toEqual([
      { _tag: "Note", message: "mze v1.0.0" },
    ]);
  }).pipe(Effect.provide(live)),
);

it.live("says what is wrong and what to do, and exits with code 2", () =>
  Effect.gen(function* () {
    const error = yield* failure(mze.read`db push`);
    expect(error).toMatchObject({ exitCode: 2, stdout: "" });
    expect(error.stderr).toBe(
      [
        "→ db push",
        "error  `db push` can delete data, so it needs your consent",
        "help   Run `bun run mze db push --accept-data-loss`.",
        "",
      ].join("\n"),
    );
  }).pipe(Effect.provide(live)),
);

it.live("reports a wrong command line as one event", () =>
  Effect.gen(function* () {
    const error = yield* failure(mze.read`--json not-a-command`);
    expect(error).toMatchObject({ exitCode: 2, stdout: "" });
    expect(events(error.stderr)).toMatchObject([
      { _tag: "Failed", exitCode: 2, reasons: [expect.stringContaining("Unknown subcommand")] },
    ]);
  }).pipe(Effect.provide(live)),
);

it.live("adds nothing of Bun to the events", () =>
  Effect.gen(function* () {
    const error = yield* failure(Program.read`bun run mze db push --json`);
    expect(error.exitCode).toBe(2);
    expect(events(error.stdout)).toEqual([{ _tag: "Started", command: "db push" }]);
    expect(events(error.stderr)).toMatchObject([{ _tag: "Failed", exitCode: 2 }]);
  }).pipe(Effect.provide(live)),
);

it.live("writes the whole doctor report on stdout, and fails for its faults", () =>
  Effect.gen(function* () {
    const { env } = yield* withExecutables({
      bun: "echo 0.0.0",
      docker: "echo Docker version 1.0.0",
      portless: "echo portless 0.15.5",
    });
    const error = yield* failure(mze.at({ env }).read`doctor --json`);
    expect(error).toMatchObject({ exitCode: 1, stderr: "" });

    const checks = yield* Schema.decodeEffect(Schema.fromJsonString(Doctor.view.result))(
      error.stdout,
    );
    expect(checks.find(({ name }) => name === "bun")?.finding).toMatchObject({
      _tag: "Failed",
      reason: "bun 1.5.0 is required, and 0.0.0 is installed",
    });
    // Docker printed no JSON here, and that must not hide the other checks.
    expect(checks.find(({ name }) => name === "containers")?.finding).toMatchObject({
      _tag: "Failed",
      reason: expect.stringContaining("`docker compose ps` printed something"),
    });
  }).pipe(Effect.scoped, Effect.provide(live)),
);

it.live.each([
  { exitCode: 130, signal: "INT" },
  { exitCode: 143, signal: "TERM" },
])(
  "exits with code $exitCode on SIG$signal, after its descendants stop",
  ({ exitCode, signal }) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const grandchild = [
        'const { writeFileSync } = require("node:fs")',
        'process.once("SIGTERM", () => { writeFileSync(process.env.MZE_GRANDCHILD_FILE, "SIGTERM"); process.exit(0) })',
        // The signal goes to mze only after this process can record its own.
        `process.kill(Number(process.env.MZE_PID), "SIG${signal}")`,
        "setInterval(() => {}, 1000)",
      ].join(";");
      const { directory, env } = yield* withExecutables({
        docker: [
          "trap 'printf SIGTERM > \"$MZE_CHILD_FILE\"; exit 0' TERM INT",
          `MZE_PID="$PPID" "${process.execPath}" -e '${grandchild}' &`,
          "while :; do sleep 0.1; done",
        ].join("\n"),
      });
      const files = {
        MZE_CHILD_FILE: `${directory}/child.txt`,
        MZE_GRANDCHILD_FILE: `${directory}/grandchild.txt`,
      };
      const error = yield* failure(mze.at({ env: { ...env, ...files } }).read`services status`);
      expect(error.exitCode).toBe(exitCode);

      for (const file of Object.values(files)) {
        const text = yield* fs.readFileString(file).pipe(
          Effect.filterOrFail((content) => content !== ""),
          Effect.retry({ schedule: Schedule.spaced("20 millis"), times: 250 }),
        );
        expect(text).toBe("SIGTERM");
      }
    }).pipe(Effect.scoped, Effect.provide(live)),
  30_000,
);

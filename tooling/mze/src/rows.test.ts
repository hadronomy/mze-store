import { expect, it } from "@effect/vitest";
import ansiEscapes from "ansi-escapes";
import { Effect } from "effect";
import * as TestClock from "effect/testing/TestClock";

import { Plan } from "./plan.ts";
import { Row, Rows } from "./rows.ts";
import { Terminal } from "./terminal.ts";
import { Chalk } from "chalk";
import { paint } from "./text.ts";

const { Failed, Planned, Started, Succeeded } = Plan.Progress.cases;

const render = (rows: ReadonlyArray<Row>, columns = 60) =>
  paint(Rows.frame(rows, { columns }), new Chalk({ level: 0 }));

const running = (
  name: string,
  fields: Partial<Extract<Row, { readonly _tag: "Running" }>> = {},
): Row =>
  Row.Running({
    log: "",
    name,
    pending: "",
    subtasks: fields.subtasks ?? [],
    tail: fields.tail ?? "",
  });

it("renders one line for each row, with the mark of its state", () => {
  expect(
    render([
      Row.Succeeded({ elapsedMillis: 400, name: "oxlint plugin" }),
      Row.Failed({ elapsedMillis: 1234, log: "", name: "packages" }),
      Row.Skipped({ name: "apps" }),
      Row.Waiting({ name: "lint" }),
    ]),
  ).toBe("  ✔ oxlint plugin  0.4s\n  ✗ packages  1.2s\n  ○ apps  skipped\n  ○ lint\n");
  expect(render([])).toBe("");
});

it("gives a running row a spinner and its tail", () => {
  expect(render([running("packages", { tail: "~/packages/ui$ vp pack" })])).toBe(
    "  ⠋ packages\n    ~/packages/ui$ vp pack\n",
  );
});

it("cuts a tail that is wider than the terminal", () => {
  const lines = render([running("packages", { tail: "x".repeat(80) })], 20).split("\n");
  // One column stays free. A wrapped line would break the count of lines to erase.
  expect(lines[1]).toHaveLength(19);
  expect(lines[1]?.endsWith("…")).toBe(true);
});

it("shows the running tasks below their phase, in place of the tail", () => {
  expect(
    render([
      running("packages", {
        subtasks: [
          { command: "vp pack", task: "@mze-store/ui#build" },
          { command: "varlock codegen", task: "@mze-store/auth#build" },
        ],
        tail: "hidden",
      }),
    ]),
  ).toBe(
    "  ⠋ packages\n" +
      "      ⠋ @mze-store/ui#build  vp pack\n" +
      "      ⠋ @mze-store/auth#build  varlock codegen\n",
  );
});

it("counts the tasks that do not fit", () => {
  const subtasks = Array.from({ length: 7 }, (_, index) => ({
    command: "vp pack",
    task: `pkg-${index}#build`,
  }));
  const lines = render([running("packages", { subtasks })])
    .trimEnd()
    .split("\n");
  expect(lines).toHaveLength(7);
  expect(lines.at(-1)).toBe("      +2 more");
});

it("adds a task when it starts and removes it when it ends", () => {
  const started = Rows.applyMarkers(
    [],
    [
      "[@mze-store/db#build] ~/packages/db$ vp pack ⊘ cache disabled",
      "[@mze-store/ui#build] ~/packages/ui$ vp pack ⊘ cache disabled",
      "ℹ Build start",
    ],
  );
  expect(started.map(({ task }) => task)).toEqual(["@mze-store/db#build", "@mze-store/ui#build"]);
  expect(
    Rows.applyMarkers(started, ["── [@mze-store/db#build] ──"]).map(({ task }) => task),
  ).toEqual(["@mze-store/ui#build"]);
});

it("replaces a task that announces itself twice", () => {
  // Vite+ splits `varlock codegen && vp pack` into two runs under one name.
  expect(
    Rows.applyMarkers(
      [],
      [
        "[@mze-store/auth#build] ~/packages/auth$ varlock codegen ⊘ cache disabled",
        "[@mze-store/auth#build] ~/packages/auth$ vp pack ⊘ cache disabled",
      ],
    ),
  ).toEqual([{ command: "vp pack", task: "@mze-store/auth#build" }]);
});

it("takes the last line with text and drops ANSI codes", () => {
  expect(Rows.lastLine("\u001B[32mbuilding\u001B[39m\n\n")).toBe("building");
  expect(Rows.lastLine("first\nsecond\n")).toBe("second");
  expect(Rows.lastLine("\n  \n")).toBeUndefined();
});

/** Uses one region until its scope closes, and gives what was on stderr before and after that. */
const show = <E>(
  use: (region: Rows.Region) => Effect.Effect<void, E>,
  options: { readonly columns?: number; readonly verbose?: boolean } = {},
) =>
  Effect.gen(function* () {
    const memory = Terminal.memory(
      options.columns === undefined ? {} : { stderr: options.columns },
    );
    const open = yield* Rows.open({ verbose: options.verbose ?? false }).pipe(
      Effect.flatMap((region) => Effect.andThen(use(region), memory.read("stderr"))),
      Effect.scoped,
      Effect.provide(memory.layer),
    );
    expect(yield* memory.read("stdout")).toBe("");
    return { closed: yield* memory.read("stderr"), memory, open };
  });

const failingPackages = ({ child, report }: Rows.Region) =>
  Effect.gen(function* () {
    yield* report(Planned.make({ phases: ["packages"] }));
    yield* report(Started.make({ phase: "packages" }));
    yield* child("packages", "first error\n");
    yield* child("packages", "later noise\n");
    yield* report(Failed.make({ elapsedMillis: 0, phase: "packages" }));
  });

it.effect("writes one line for each change in a pipe, then settles the rest", () =>
  Effect.gen(function* () {
    const { closed } = yield* show(({ report }) =>
      Effect.gen(function* () {
        yield* report(Planned.make({ phases: ["packages", "apps"] }));
        yield* report(Started.make({ phase: "packages" }));
        yield* report(Succeeded.make({ elapsedMillis: 1234, phase: "packages" }));
      }),
    );
    expect(closed).toBe("  → packages\n  ✔ packages  1.2s\n  ○ apps  skipped\n");
  }),
);

it.effect("shows the whole output of the failed phase when the scope closes", () =>
  Effect.gen(function* () {
    const { closed, open } = yield* show(failingPackages);
    expect(open).not.toContain("first error");
    // The start of the log names the cause, so it must survive.
    expect(closed).toContain("\nfirst error\nlater noise\n");
  }),
);

it.effect("passes child output through and prints it one time when verbose", () =>
  Effect.gen(function* () {
    const { closed, open } = yield* show(failingPackages, { verbose: true });
    expect(open).toContain("── packages ──");
    expect(open).toContain("first error\n");
    expect(closed.split("first error\n")).toHaveLength(2);
  }),
);

it.effect("drops output that belongs to no running phase", () =>
  Effect.gen(function* () {
    const { closed } = yield* show(({ child, report }) =>
      Effect.gen(function* () {
        yield* report(Planned.make({ phases: ["packages"] }));
        yield* report(Started.make({ phase: "packages" }));
        yield* child(undefined, "stray\n");
        yield* child("apps", "stray\n");
        yield* report(Failed.make({ elapsedMillis: 0, phase: "packages" }));
        yield* child("packages", "stray\n");
      }),
    );
    expect(closed).not.toContain("stray");
  }),
);

it.effect("animates in a terminal, restores the cursor, and then draws nothing more", () =>
  Effect.gen(function* () {
    const { closed, memory, open } = yield* show(
      (region) => Effect.andThen(failingPackages(region), TestClock.adjust("240 millis")),
      { columns: 40 },
    );
    expect(open).toContain(ansiEscapes.cursorHide);
    expect(open).toContain(ansiEscapes.eraseDown);
    expect(open).not.toContain(ansiEscapes.cursorShow);
    expect(closed.endsWith(ansiEscapes.cursorShow)).toBe(true);
    expect(closed).toContain("first error\n");

    // Another frame here would stack a second copy of the rows below the log.
    yield* TestClock.adjust("400 millis");
    expect(yield* memory.read("stderr")).toBe(closed);
  }).pipe(Effect.provide(TestClock.layer())),
);

it.effect("moves the spinner while a phase runs", () =>
  Effect.gen(function* () {
    const { open } = yield* show(
      ({ report }) =>
        Effect.gen(function* () {
          yield* report(Planned.make({ phases: ["packages"] }));
          yield* report(Started.make({ phase: "packages" }));
          yield* TestClock.adjust("240 millis");
        }),
      { columns: 40 },
    );
    expect(open).toContain("⠹");
  }).pipe(Effect.provide(TestClock.layer())),
);

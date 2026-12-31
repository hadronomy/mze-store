import ansiEscapes from "ansi-escapes";
import { Data, Effect, Fiber, Option, Ref, type Scope } from "effect";

import type { Plan } from "./plan.ts";
import { TaskLog } from "./task-log.ts";
import { Terminal } from "./terminal.ts";
import { bad, cut, elapsed, hint, type Line, line, ok, quiet, strong } from "./text.ts";

/**
 * One Vite+ task that runs inside a phase.
 *
 * It appears when the runner announces it and leaves when the runner closes
 * it. It has no mark, because the runner never says in the stream whether a
 * task passed.
 */
export interface Subtask {
  readonly task: string;
  readonly command: string;
}

/** A row has only what its state can have: no log before it runs, and no time before it ends. */
export type Row = Data.TaggedEnum<{
  Waiting: { readonly name: string };
  Running: {
    readonly name: string;
    /** Everything the phase printed, so a failure can show its first error. */
    readonly log: string;
    /** The part of a line that waits for the chunk that ends it. */
    readonly pending: string;
    readonly subtasks: ReadonlyArray<Subtask>;
    /** The last line with text. It shows only while no subtask is known. */
    readonly tail: string;
  };
  Succeeded: { readonly name: string; readonly elapsedMillis: number };
  Failed: { readonly name: string; readonly elapsedMillis: number; readonly log: string };
  Skipped: { readonly name: string };
}>;
export const Row = Data.taggedEnum<Row>();

const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;
const FRAME_INTERVAL = "80 millis";
/** Vite+ runs four tasks at once by default. The limit is for a higher setting. */
const MAX_SUBTASKS = 5;
const SUBTASK_INDENT = 6;
const TAIL_INDENT = 4;

const started = (name: string) =>
  Row.Running({ log: "", name, pending: "", subtasks: [], tail: "" });

/** The last line with text, or nothing for a chunk of blank lines, so the tail stays. */
export const lastLine = (text: string): string | undefined =>
  TaskLog.plainText(text)
    .split("\n")
    .map((each) => each.trim())
    .findLast((each) => each !== "");

/**
 * Folds the markers in some lines into the set of running tasks.
 *
 * Vite+ splits a compound `a && b` command into two runs under one name, so a
 * start replaces the entry with its name.
 */
export const applyMarkers = (
  subtasks: ReadonlyArray<Subtask>,
  lines: ReadonlyArray<string>,
): ReadonlyArray<Subtask> =>
  lines.reduce<ReadonlyArray<Subtask>>((current, each) => {
    const found = TaskLog.marker(each);
    if (found === undefined) return current;
    const others = current.filter(({ task }) => task !== found.task);
    return found.kind === "started"
      ? [...others, { command: found.command, task: found.task }]
      : others;
  }, subtasks);

/** One row, with what happens inside it while it runs. One column stays free, so no line wraps. */
const linesOf = (row: Row, spinner: number, columns: number): ReadonlyArray<Line> =>
  Row.$match(row, {
    Waiting: ({ name }) => [line`  ${quiet("○")} ${quiet(name)}`],
    Skipped: ({ name }) => [line`  ${quiet("○")} ${quiet(name)}  ${quiet("skipped")}`],
    Succeeded: ({ elapsedMillis, name }) => [
      line`  ${ok("✔")} ${name}  ${quiet(elapsed(elapsedMillis))}`,
    ],
    Failed: ({ elapsedMillis, name }) => [
      line`  ${bad("✗")} ${name}  ${quiet(elapsed(elapsedMillis))}`,
    ],
    Running: ({ name, subtasks, tail }) => {
      const mark = hint(SPINNER[spinner % SPINNER.length] ?? SPINNER[0]);
      const head = line`  ${mark} ${name}`;
      if (subtasks.length === 0) {
        const text = cut(tail, columns - TAIL_INDENT - 1);
        return text === "" ? [head] : [head, line`${" ".repeat(TAIL_INDENT)}${quiet(text)}`];
      }
      const indent = " ".repeat(SUBTASK_INDENT);
      const hidden = subtasks.length - MAX_SUBTASKS;
      return [
        head,
        ...subtasks.slice(0, MAX_SUBTASKS).map(({ command, task }) => {
          const label = cut(`${task}  ${command}`.trimEnd(), columns - SUBTASK_INDENT - 3);
          return line`${indent}${mark} ${quiet(label)}`;
        }),
        ...(hidden > 0 ? [line`${indent}${quiet(`+${hidden} more`)}`] : []),
      ];
    },
  });

export const frame = (
  rows: ReadonlyArray<Row>,
  options: { readonly columns: number; readonly spinner?: number },
): ReadonlyArray<Line> =>
  rows.flatMap((row) => linesOf(row, options.spinner ?? 0, options.columns));

/** The part of the terminal that shows one plan. It takes each write until its scope closes. */
export interface Region {
  readonly report: (progress: Plan.Progress) => Effect.Effect<void, Terminal.Unwritable>;
  /**
   * Adds child output to the row of its phase.
   *
   * Output without a running phase is dropped. To guess its row is worse,
   * because several can run at the same time.
   */
  readonly child: (
    phase: string | undefined,
    text: string,
  ) => Effect.Effect<void, Terminal.Unwritable>;
}

/**
 * Shows the rows of one plan below the text that is on the terminal.
 *
 * A terminal gets animated rows. A pipe or a log gets one line for each
 * change. With `verbose`, child output passes through, with a rule before each
 * phase. When the scope closes, the rows settle and the output of the failed
 * phase follows them.
 */
export const open = Effect.fnUntraced(function* (options: {
  readonly verbose: boolean;
}): Effect.fn.Return<Region, Terminal.Unwritable, Terminal.Service | Scope.Scope> {
  const terminal = yield* Terminal.Service;
  const lane = terminal.stderr;
  const rows = yield* Ref.make<ReadonlyArray<Row>>([]);
  const spinner = yield* Ref.make(0);
  /** The number of frame lines on the screen, which the next frame erases. */
  const drawn = yield* Ref.make(0);

  const columns = Effect.map(
    lane.columns,
    Option.getOrElse(() => Terminal.usableColumns(undefined)),
  );
  const isAnimated = !options.verbose && Option.isSome(yield* lane.columns);

  const erased = Effect.map(Ref.getAndSet(drawn, 0), (count) =>
    count === 0 ? "" : ansiEscapes.cursorUp(count) + ansiEscapes.eraseDown,
  );
  const print = (lines: ReadonlyArray<Line>) => Terminal.print(lane, lines);

  const draw = Effect.gen(function* () {
    const lines = frame(yield* Ref.get(rows), {
      columns: yield* columns,
      spinner: yield* Ref.get(spinner),
    });
    // One write for both, so the terminal never shows the gap between them.
    yield* lane.write(`${yield* erased}${lane.paint(lines)}`);
    yield* Ref.set(drawn, lines.length);
  });

  const replace = (name: string, next: (row: Row) => Row) =>
    Ref.update(rows, (all) => all.map((row) => (row.name === name ? next(row) : row)));

  /** The new row, for the modes that write a line instead of a frame. */
  const announce = Effect.fnUntraced(function* (row: Row) {
    if (isAnimated) return yield* draw;
    if (row._tag !== "Running") return yield* print(frame([row], { columns: yield* columns }));
    if (!options.verbose) return yield* print([line`  ${hint("→")} ${row.name}`]);
    const rule = "─".repeat(Math.max(0, (yield* columns) - row.name.length - 5));
    return yield* print([line``, line`${quiet("──")} ${strong(row.name)} ${quiet(rule)}`]);
  });

  const become = (row: Row) =>
    Effect.andThen(
      replace(row.name, () => row),
      announce(row),
    );

  const logOf = (name: string) =>
    Effect.map(Ref.get(rows), (all) => {
      const row = all.find((each) => each.name === name);
      return row?._tag === "Running" ? row.log : "";
    });

  if (isAnimated) {
    yield* Effect.acquireRelease(lane.write(ansiEscapes.cursorHide), () =>
      lane.write(ansiEscapes.cursorShow).pipe(Effect.ignore),
    );
  }
  const painter = isAnimated
    ? yield* Ref.update(spinner, (count) => count + 1).pipe(
        Effect.andThen(draw),
        Effect.andThen(Effect.sleep(FRAME_INTERVAL)),
        Effect.forever,
        Effect.forkScoped,
      )
    : undefined;

  // Finalizers run in reverse, so the rows settle while the cursor is hidden.
  yield* Effect.addFinalizer(() =>
    Effect.gen(function* () {
      if (painter !== undefined) yield* Fiber.interrupt(painter);
      // After an interruption, some rows never got their last event.
      const waiting = (yield* Ref.get(rows)).filter(Row.$is("Waiting"));
      const skipped = waiting.map(({ name }) => Row.Skipped({ name }));
      for (const row of skipped) yield* replace(row.name, () => row);
      if (isAnimated) yield* draw;
      else yield* print(frame(skipped, { columns: yield* columns }));

      const failed = (yield* Ref.get(rows)).find(Row.$is("Failed"));
      // Verbose printed this text as it arrived.
      if (failed !== undefined && failed.log !== "" && !options.verbose) {
        yield* lane.write(`\n${failed.log}${failed.log.endsWith("\n") ? "" : "\n"}`);
      }
    }).pipe(Effect.ignore),
  );

  return {
    report: (progress) =>
      Effect.gen(function* () {
        switch (progress._tag) {
          case "Planned":
            yield* Ref.set(
              rows,
              progress.phases.map((name) => Row.Waiting({ name })),
            );
            return isAnimated ? yield* draw : undefined;
          case "Started":
            return yield* become(started(progress.phase));
          case "Skipped":
            return yield* become(Row.Skipped({ name: progress.phase }));
          case "Succeeded":
            return yield* become(
              Row.Succeeded({ elapsedMillis: progress.elapsedMillis, name: progress.phase }),
            );
          case "Failed":
            return yield* become(
              Row.Failed({
                elapsedMillis: progress.elapsedMillis,
                log: yield* logOf(progress.phase),
                name: progress.phase,
              }),
            );
        }
      }),
    child: (phase, text) =>
      Effect.gen(function* () {
        const row = (yield* Ref.get(rows)).find(({ name }) => name === phase);
        if (row?._tag !== "Running") return;
        const { lines, pending } = TaskLog.takeLines(row.pending, text);
        yield* replace(row.name, () =>
          Row.Running({
            log: `${row.log}${text}`,
            name: row.name,
            pending,
            subtasks: applyMarkers(row.subtasks, lines),
            tail: lastLine(text) ?? row.tail,
          }),
        );
        if (options.verbose) yield* lane.write(text);
      }),
  };
});

export * as Rows from "./rows.ts";

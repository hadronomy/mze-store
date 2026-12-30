import { Chalk, chalkStderr, type ChalkInstance } from "chalk";
import { Clock, Context, Effect, Layer, Option, Stdio, Stream } from "effect";
import type { PlatformError } from "effect/PlatformError";

import type { Environment } from "./environment.ts";
import type { Phase } from "./phase.ts";
import { elapsed, Renderer } from "./renderer.ts";

export type Mode = "human" | "json";
export type OutputStream = "stderr" | "stdout";

type MessageData =
  | {
      readonly message: string;
      readonly detail?: string;
      readonly name?: never;
      readonly passed?: never;
      readonly postgres?: never;
      readonly redis?: never;
    }
  | {
      readonly detail?: string;
      readonly message: string;
      readonly name: string;
      readonly passed: boolean;
      readonly postgres?: never;
      readonly redis?: never;
    }
  | {
      readonly message: string;
      readonly postgres: number;
      readonly redis: number;
      readonly detail?: never;
      readonly name?: never;
      readonly passed?: never;
    };

interface BaseEvent {
  readonly command: string;
  readonly stream: OutputStream;
}

export type Event =
  | (BaseEvent & {
      readonly data: string;
      /** Which running phase produced this chunk, when the caller runs inside one. */
      readonly phase?: string;
      readonly event: "child-output";
    })
  | (BaseEvent & {
      readonly data: Environment.Item;
      readonly event: "environment";
    })
  | (BaseEvent & {
      readonly data: { readonly exitCode: number; readonly message: string };
      readonly event: "failed";
    })
  | (BaseEvent & {
      readonly data: MessageData;
      readonly event: "message";
    })
  | (BaseEvent & {
      readonly data: { readonly phases: ReadonlyArray<string> };
      readonly event: "phase-plan";
    })
  | (BaseEvent & {
      readonly data: { readonly phase: string; readonly elapsedMillis: 0 };
      readonly event: "phase-started";
    })
  | (BaseEvent & {
      readonly data: { readonly phase: string; readonly elapsedMillis: number };
      readonly event: "phase-succeeded" | "phase-failed";
    })
  | (BaseEvent & {
      readonly data: { readonly phase: string; readonly elapsedMillis?: never };
      readonly event: "phase-skipped";
    })
  | (BaseEvent & {
      readonly event: "started";
    })
  | (BaseEvent & {
      readonly data?: { readonly elapsedMillis: number };
      readonly event: "succeeded";
    });

export const phaseEvent = (command: string, progress: Phase.Progress): Event => {
  const stdout = { command, stream: "stdout" } as const;
  switch (progress._tag) {
    case "Planned":
      return { ...stdout, event: "phase-plan", data: { phases: progress.phases } };
    case "Started":
      return {
        ...stdout,
        event: "phase-started",
        data: { phase: progress.phase, elapsedMillis: 0 },
      };
    case "Skipped":
      return { ...stdout, event: "phase-skipped", data: { phase: progress.phase } };
    case "Succeeded":
    case "Failed": {
      const data = { phase: progress.phase, elapsedMillis: progress.elapsedMillis };
      return progress._tag === "Failed"
        ? { command, stream: "stderr", event: "phase-failed", data }
        : { ...stdout, event: "phase-succeeded", data };
    }
  }
};

export interface Interface {
  readonly write: (event: Event) => Effect.Effect<void, PlatformError>;
}

export class Service extends Context.Service<Service, Interface>()("@mze-store/tooling/Output") {}

export interface Options {
  /** Force color in tests. Omit this field to use Chalk's stream detection. */
  readonly color?: boolean;
}

const indent = (text: string, prefix = "  "): string =>
  text
    .split("\n")
    .map((line) => `${prefix}${line}`)
    .join("\n");

function environmentRow(item: Environment.Item, colors: ChalkInstance): string {
  const origins = {
    default: "default",
    file: item.file ?? "file",
    services: "set by mze when the services start",
    shell: "shell",
    unset: "not set",
  } satisfies Record<Environment.Origin, string>;
  const mark =
    item.problem !== undefined
      ? colors.red("✗")
      : item.origin === "unset"
        ? colors.dim("○")
        : colors.green("✓");
  // Pad before coloring: escape codes count as characters.
  const name = colors.bold(item.name.padEnd(20));
  const kind = item.sensitive ? colors.dim(" · secret") : "";
  const problem = item.problem === undefined ? "" : `\n${indent(colors.red(item.problem), "    ")}`;
  return `${mark} ${colors.dim(item.application.padEnd(11))}${name}${origins[item.origin]}${kind}${problem}\n`;
}

function humanText(event: Event, colors: ChalkInstance): string {
  if (event.event === "child-output") {
    return event.data;
  }

  // Phase rows belong to the renderer, which owns the cursor. Printing them
  // here too would duplicate every row and corrupt a live frame.
  if (
    event.event === "phase-plan" ||
    event.event === "phase-started" ||
    event.event === "phase-succeeded" ||
    event.event === "phase-failed" ||
    event.event === "phase-skipped"
  ) {
    return "";
  }

  if (event.event === "environment") {
    return environmentRow(event.data, colors);
  }

  if (event.event === "failed") {
    return `${colors.red("✗")} ${colors.bold(event.command)} ${colors.dim(`failed (exit ${event.data.exitCode})`)} ${colors.dim("—")} ${event.data.message}\n`;
  }

  if (event.event === "message") {
    const rowIndent = event.command === "doctor" ? "  " : "";
    const detailIndent = `${rowIndent}  `;
    if ("name" in event.data && "passed" in event.data) {
      const mark = event.data.passed ? colors.green("✓") : colors.red("✗");
      const detail =
        event.data.detail !== undefined && event.data.detail.length > 0
          ? `\n${indent(colors.dim(event.data.detail), detailIndent)}`
          : "";
      return `${rowIndent}${mark} ${colors.bold(event.data.name)}${detail}\n`;
    }

    const mark = event.stream === "stderr" ? colors.red("!") : colors.cyan("·");
    return `${rowIndent}${mark} ${event.data.message}\n`;
  }

  if (event.event === "started") {
    return `${colors.cyan("→")} ${colors.bold(event.command)} ${colors.dim("started")}\n`;
  }

  if (event.event === "succeeded") {
    const took = event.data === undefined ? "" : ` ${elapsed(event.data.elapsedMillis)}`;
    return `${colors.green("✔")} ${colors.bold(event.command)} ${colors.dim(`ready${took}`)}\n`;
  }

  return "";
}

export const layer = (mode: Mode, options: Options = {}) =>
  Layer.effect(
    Service,
    Effect.gen(function* () {
      const stdio = yield* Stdio.Stdio;

      const write = Effect.fn("Output.write")(function* (event: Event) {
        // Looked up per call, not once at layer build: a batch command
        // provides `Renderer.Service` narrowly around its own workflow, not
        // for the whole command, so whether it is present can genuinely
        // differ between one `write` call and the next. When it is there it
        // owns the terminal, so child output becomes a row's tail instead of
        // scrolling past.
        const renderer = yield* Effect.serviceOption(Renderer.Service);
        if (mode === "human" && Option.isSome(renderer) && event.event === "child-output") {
          return yield* renderer.value.childOutput(event.phase, event.data, event.stream);
        }

        const text =
          mode === "human"
            ? humanText(
                event,
                options.color === undefined
                  ? event.stream === "stderr"
                    ? chalkStderr
                    : new Chalk()
                  : new Chalk({ level: options.color ? 1 : 0 }),
              )
            : `${JSON.stringify({
                command: event.command,
                data: "data" in event ? event.data : undefined,
                event: event.event,
                phase: "phase" in event ? event.phase : undefined,
                stream: event.stream,
                time: new Date(yield* Clock.currentTimeMillis).toISOString(),
                version: 3,
              })}\n`;

        if (text === "") {
          return;
        }

        const sink =
          event.stream === "stdout"
            ? stdio.stdout({ endOnDone: false })
            : stdio.stderr({ endOnDone: false });

        yield* Stream.make(text).pipe(Stream.run(sink));
      });

      return Service.of({ write });
    }),
  );

export * as Output from "./output.ts";

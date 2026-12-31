import type { ChalkInstance } from "chalk";
import { Predicate } from "effect";

import type { Problem } from "./problem.ts";

/** What a part of a line means. Only `paint` knows the color of a meaning. */
export type Tone =
  | "plain"
  | "quiet"
  | "strong"
  | "ok"
  | "bad"
  | "warn"
  | "hint"
  | "code"
  | "pass"
  | "fail";

export interface Span {
  readonly tone: Tone;
  readonly text: string;
}
export type Line = ReadonlyArray<Span>;

const span =
  (tone: Tone) =>
  (text: string): Span => ({ tone, text });
export const plain = span("plain");
export const quiet = span("quiet");
export const strong = span("strong");
export const ok = span("ok");
export const bad = span("bad");
export const warn = span("warn");
export const hint = span("hint");
export const code = span("code");
export const pass = span("pass");
export const fail = span("fail");

type Part = string | number | Span | Line;

const spansOf = (part: Part): Line => {
  if (Predicate.isString(part) || Predicate.isNumber(part)) {
    return [plain(`${part}`)];
  }
  return "tone" in part ? [part] : part;
};

/**
 * A line of spans. A part without a tone is plain text.
 *
 * ```ts
 * line`  ${ok("✔")} ${name}  ${quiet("1.2s")}`
 * ```
 */
export const line = (strings: TemplateStringsArray, ...parts: ReadonlyArray<Part>): Line =>
  strings
    .flatMap((text, index) => [plain(text), ...parts.slice(index, index + 1).flatMap(spansOf)])
    .filter(({ text }) => text !== "");

export const empty: Line = [];

/** A sentence whose commands stand between backticks. With color, the color takes their place. */
export const prose = (text: string): Line =>
  text
    .split("`")
    .map((part, index) => (index % 2 === 0 ? plain(part) : code(part)))
    .filter((part) => part.text !== "");

/** The first line of a reason is ours. The rest can be the output of a program, so it stays as is. */
const linesOf = (text: string): ReadonlyArray<Line> =>
  text.split("\n").map((each, index) => (index === 0 ? prose(each) : [plain(each)]));

const block = (label: Span, texts: ReadonlyArray<string>): ReadonlyArray<Line> =>
  texts
    .flatMap(linesOf)
    .map((each, index) => line`${index === 0 ? label : " ".repeat(label.text.length)}  ${each}`);

/** Why something failed, and then what corrects it. */
export const problem = ({ help, reasons }: Problem.Problem): ReadonlyArray<Line> => [
  ...block(bad("error"), reasons),
  ...block(hint("help "), help),
];

const plainOf = (spans: Line) => spans.map(({ text }) => text).join("");

export const width = (spans: Line): number => plainOf(spans).length;

/** Fills a line to a column, so the next part starts on the grid. */
export const upTo = (column: number, spans: Line): Line => [
  ...spans,
  plain(" ".repeat(Math.max(0, column - width(spans)))),
];

/** Cuts text that is too long for its place, and shows that it did. */
export const cut = (text: string, size: number): string => {
  if (size <= 1) {
    return "";
  }
  return text.length <= size ? text : `${text.slice(0, size - 1)}…`;
};

/** A duration for a person, such as `47.5s` or `3m 28s`. */
export const elapsed = (millis: number): string => {
  const tenths = Math.round(millis / 100);
  if (tenths < 600) {
    return `${(tenths / 10).toFixed(1)}s`;
  }
  const seconds = Math.round(millis / 1000);
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
};

const paints = {
  plain: () => (text) => text,
  quiet: (colors) => colors.dim,
  strong: (colors) => colors.bold,
  ok: (colors) => colors.green,
  bad: (colors) => colors.red,
  warn: (colors) => colors.yellow,
  hint: (colors) => colors.cyan,
  code: (colors) => (text) => (colors.level === 0 ? `\`${text}\`` : colors.cyan(text)),
  pass: (colors) => colors.bold.black.bgGreen,
  fail: (colors) => colors.bold.black.bgRed,
} satisfies Record<Tone, (colors: ChalkInstance) => (text: string) => string>;

/** The bytes for a terminal, with one line break after each line. */
export const paint = (lines: ReadonlyArray<Line>, colors: ChalkInstance): string =>
  lines
    .map((spans) => `${spans.map(({ text, tone }) => paints[tone](colors)(text)).join("")}\n`)
    .join("");

export * as Text from "./text.ts";

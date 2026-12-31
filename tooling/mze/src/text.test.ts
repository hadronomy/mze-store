import { expect, it } from "@effect/vitest";
import { Chalk } from "chalk";

import { Text } from "./text.ts";

const plain = new Chalk({ level: 0 });
const color = new Chalk({ level: 1 });

it("joins text, numbers, spans and lines into one line", () => {
  const inner = Text.line`${Text.quiet("b")}`;
  expect(Text.paint([Text.line`a ${1} ${inner}`], plain)).toBe("a 1 b\n");
});

it("shows a command by its color, and by its backticks without color", () => {
  const help = [Text.prose("Run `mise install`.")];
  expect(Text.paint(help, plain)).toBe("Run `mise install`.\n");
  expect(Text.paint(help, color)).toBe("Run \u001B[36mmise install\u001B[39m.\n");
});

it("aligns every line of a problem below its label", () => {
  const lines = Text.problem({ help: ["Run `a`."], reasons: ["It broke\nraw `output`", "cause"] });
  expect(Text.paint(lines, plain)).toBe(
    ["error  It broke", "       raw `output`", "       cause", "help   Run `a`.", ""].join("\n"),
  );
});

it("cuts text that is too long and leaves the rest alone", () => {
  expect(Text.cut("packages", 8)).toBe("packages");
  expect(Text.cut("packages", 5)).toBe("pack…");
  expect(Text.cut("packages", 0)).toBe("");
});

it("formats elapsed time in seconds, then in minutes", () => {
  expect(Text.elapsed(400)).toBe("0.4s");
  expect(Text.elapsed(59_900)).toBe("59.9s");
  expect(Text.elapsed(59_990)).toBe("1m 00s");
  expect(Text.elapsed(64_000)).toBe("1m 04s");
});

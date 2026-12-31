import { expect, it } from "@effect/vitest";
import { Chalk } from "chalk";
import { Effect, Option, Schema } from "effect";

import { paint } from "./text.ts";
import { View } from "./view.ts";

type Item = View.Item<"tools" | "services">;

const outcome = (items: ReadonlyArray<Item>, millis = 0) =>
  View.outcome(
    View.make({
      groups: ["tools", "services"],
      items: () => items,
      noun: "check",
      result: Schema.String,
    }),
    "the result",
    millis,
  );

const show = (items: ReadonlyArray<Item>, columns: Option.Option<number>, millis?: number) =>
  paint(View.render(outcome(items, millis), columns), new Chalk({ level: 0 }))
    .split("\n")
    .map((line) => line.trimEnd());

const healthy: ReadonlyArray<Item> = [
  { group: "tools", name: "node", state: View.fact("26.15.1") },
  { group: "tools", name: "docker", state: View.ok },
];
const broken: ReadonlyArray<Item> = [
  ...healthy,
  { group: "services", name: "redis", state: View.notice("not running") },
  { group: "services", name: "postgres", state: View.bad("no port", "Run `mze services start`.") },
  { group: "services", name: "queue", state: View.bad("no port", "Run `mze services start`.") },
];

it("does not compile with an unknown group or a fault without a reason", () => {
  const refused = () => {
    // @ts-expect-error A fault needs a reason.
    View.bad();
    View.make({
      groups: ["tools"],
      // @ts-expect-error "nope" is not a group of this view.
      items: () => [{ group: "nope", name: "a", state: View.ok }],
      noun: "check",
      result: Schema.String,
    });
  };
  expect(refused).toBeTypeOf("function");
});

it("shows a person the faults first, and one remark for things with one reason", () => {
  expect(show(broken, Option.some(80), 1200)).toEqual([
    "",
    "  tools           2  ▮▮",
    "  services        3  !✗✗",
    "",
    "┃ services      postgres, queue",
    "┃               no port",
    "┃               Run `mze services start`.",
    "┃ services      redis",
    "┃               not running",
    "",
    "  tools         node  26.15.1",
    "",
    "  FAIL          2 of 5 checks failed, 1 notice  1.2s",
    "",
  ]);
});

it("shows only the groups that have something", () => {
  expect(show(healthy, Option.some(80)).join("\n")).not.toContain("services");
});

it("has one complete line for each thing in a pipe", () => {
  expect(show(broken, Option.none())).toEqual([
    "ok    tools  node: 26.15.1",
    "ok    tools  docker",
    "note  services  redis: not running",
    "FAIL  services  postgres: no port",
    "help  services  postgres: Run `mze services start`.",
    "FAIL  services  queue: no port",
    "help  services  queue: Run `mze services start`.",
    "FAIL  2 of 5 checks failed, 1 notice",
    "",
  ]);
});

it("keeps each line inside a narrow terminal", () => {
  const reason = "a reason with many words ".repeat(8).trim();
  const lines = show([{ group: "tools", name: "node", state: View.bad(reason) }], Option.some(50));
  for (const line of lines) {
    expect(line.length).toBeLessThanOrEqual(50);
  }
});

it.effect("fails only when something is bad, and names it", () =>
  Effect.gen(function* () {
    yield* outcome(broken.slice(0, 3)).verdict;
    const error = yield* Effect.flip(outcome(broken).verdict);
    expect(error.message).toBe("2 checks failed: postgres, queue");
    expect(yield* outcome(broken).json).toBe('"the result"');
  }),
);

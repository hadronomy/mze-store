import { expect, it } from "@effect/vitest";
import { Cause } from "effect";

import { Fakes } from "./fakes.ts";
import { DataLossNotAccepted } from "./database.ts";
import { Problem } from "./problem.ts";
import { View } from "./view.ts";

it("takes the reason and the help from the error itself", () => {
  expect(Problem.of(new DataLossNotAccepted())).toEqual({
    help: ["Run `bun run mze db push --accept-data-loss`."],
    reasons: ["`db push` can delete data, so it needs your consent"],
  });
});

it("follows the causes, without repeating one that the message has", () => {
  const cause = new Error("disk is full");
  expect(Problem.of(new Error("could not save", { cause })).reasons).toEqual([
    "could not save",
    "disk is full",
  ]);
  expect(Problem.of(new Error("could not save: disk is full", { cause })).reasons).toEqual([
    "could not save: disk is full",
  ]);
});

it("shows output only when it is not on the screen already", () => {
  const fields = { command: "docker compose ps", exitCode: 17, stderr: "no daemon" };
  expect(Fakes.commandFailed({ ...fields, isShown: true }).message).toBe(
    "`docker compose ps` stopped with code 17",
  );
  expect(Fakes.commandFailed({ ...fields, isShown: false }).message).toBe(
    "`docker compose ps` stopped with code 17\nno daemon",
  );
});

it("skips interruptions and errors that are on the screen", () => {
  expect(Problem.all(Cause.interrupt(1))).toEqual([]);
  const rejected = new View.Rejected({ faults: ["redis"], noun: "service" });
  expect(Problem.all(Cause.fail(rejected))).toEqual([]);
});

it("shows the stack of a defect, because only that says where it is", () => {
  const [problem] = Problem.all(Cause.die(new Error("unexpected defect")));
  expect(problem?.reasons[0]).toMatch(/unexpected defect[\s\S]*problem\.test/);
});

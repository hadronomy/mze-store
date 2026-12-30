import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";

import { runOxlintBaseline } from "~/baseline";
import { getPreferredSpecifier } from "~/rules";

const file = resolve(import.meta.dirname, "../src/index.ts");
const options = { iterations: 3, time: 0, warmup: false };

test("import policy", async ({ bench }) => {
  const preferred = getPreferredSpecifier;
  expect(preferred(file, "effect")).toBeNull();
  expect(preferred(file, "./rules")).toBe("~/rules");
  await bench("ignore 10,000 package imports", () => {
    for (let i = 0; i < 10_000; i++) preferred(file, "effect");
  }).run();
  await bench("resolve a directory import", () => {
    preferred(file, "./rules");
  }).run();
});

test("Vite+ diagnostics and two fix passes", { timeout: 120_000 }, async ({ bench }) => {
  await bench("lint and fix the reference project", async () => {
    const report = await runOxlintBaseline();
    expect(report.fix.matchesExpectedOutput && report.fix.cleanOnSecondRun).toBe(true);
  }).run(options);
});

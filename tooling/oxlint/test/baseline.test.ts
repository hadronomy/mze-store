import { expect, test } from "@effect/vitest";
import { runOxlintBaseline } from "~/baseline";

test("records each module reference and fix", { timeout: 120_000 }, async () => {
  const report = await runOxlintBaseline();

  expect(report.schemaVersion).toBe(4);
  expect(report.seed).toBe("oxlint-baseline-v4");
  expect(report.input).toMatchObject({
    fileCount: 2,
    supportedReferenceCount: 10,
  });
  expect(report.input.sourceBytes).toBeGreaterThan(0);
  expect(report.behavior.map(({ name }) => name)).toEqual([
    "import-declaration",
    "named-export",
    "export-all",
    "typescript-import-type",
    "typescript-import-equals",
    "dynamic-import-string",
    "dynamic-import-static-template",
    "commonjs-require",
    "commonjs-require-resolve",
    "specifier-suffix",
  ]);
  expect(report.behavior.map(({ diagnostic }) => [diagnostic.line, diagnostic.column])).toEqual([
    [1, 23],
    [2, 38],
    [3, 15],
    [4, 21],
    [5, 30],
    [6, 13],
    [7, 13],
    [8, 14],
    [9, 22],
    [10, 15],
  ]);

  for (const behavior of report.behavior) {
    expect(behavior.diagnostic).toMatchObject({
      code: "hadronomy(prefer-tilde-imports)",
      severity: "error",
    });
    expect(behavior.diagnostic.message).toContain("Use '~/shared/value");
    expect(behavior.fix.before).toContain("../shared/value");
    expect(behavior.fix.after).toContain("~/shared/value");
  }

  expect(report.ignored).toEqual([
    { name: "computed-dynamic-import", unchanged: true },
    { name: "shadowed-require", unchanged: true },
  ]);
  expect(report.fix).toMatchObject({
    changedOnFirstRun: true,
    matchesExpectedOutput: true,
    cleanOnSecondRun: true,
  });
});

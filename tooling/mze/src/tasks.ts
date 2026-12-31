import { Effect } from "effect";

import { Phase } from "./phase.ts";
import { Plan } from "./plan.ts";
import { Program } from "./program.ts";
import { Services } from "./services.ts";

/**
 * A Vite+ task run. By default Vite+ mixes the lines of concurrent tasks.
 * `grouped` prints each task as one block, so a failure log reads in order.
 */
export const vp = Program.within`vp run --log grouped`;

const oxlintBuild = Phase.make("oxlint plugin", vp.run`--filter @mze-store/oxlint build`);
// Vite+ builds the plugin as a prerequisite of its type check.
const oxlintTypes = Phase.make("oxlint plugin", vp.run`--filter @mze-store/oxlint check-types`);

// The workspace `types` condition points into `dist/`, so `tsc` and type-aware
// lint read built declarations and never the source of a package.
const packages = Phase.make("packages", vp.run`--filter './packages/*' build`);

const apps = Phase.make("apps", vp.run`--filter './apps/*' build`).pipe(Phase.after(packages));

const toolingTypes = Phase.make("tooling types", vp.run`--filter @mze-store/mze check-types`);

const packageTypes = Phase.make("package types", vp.run`--filter './packages/*' check-types`).pipe(
  Phase.after(packages),
);

const appTypes = Phase.make("app types", vp.run`--filter './apps/*' check-types`).pipe(
  Phase.after(packages),
);

// One run reports every format and lint failure. Type-aware lint reads
// `.medusa/types` while the Medusa type check replaces it, so it waits.
const formatAndLint = Phase.make("format and lint", Program.run`vp check --continue-on-error`).pipe(
  Phase.after(oxlintTypes, appTypes),
);

const linting = Phase.make("lint", Program.run`vp lint`).pipe(Phase.after(oxlintBuild, packages));

export const build = Plan.empty.pipe(Plan.add(oxlintBuild), Plan.add(packages), Plan.add(apps));

export const check = Plan.empty.pipe(
  Plan.add(oxlintTypes),
  Plan.add(packages),
  Plan.add(toolingTypes),
  Plan.add(packageTypes),
  Plan.add(appTypes),
  Plan.add(formatAndLint),
);

export const lint = Plan.empty.pipe(Plan.add(oxlintBuild), Plan.add(packages), Plan.add(linting));

export const format = Program.run`vp fmt`;

export const testWorkspace = Effect.gen(function* () {
  const { run } = Program.at({ env: yield* Services.environment });
  yield* run`vp test`;
  yield* run`vp run --filter medusa test`;
}).pipe(Effect.withSpan("Tasks.testWorkspace"));

export const testEndToEnd = Program.run`playwright test --config=e2e/playwright.config.ts`;

export const authSchema = Effect.gen(function* () {
  yield* vp.run`--filter @mze-store/db build`;
  yield* vp.run`--filter @mze-store/auth auth:schema`;
  yield* Program.run`vp fmt --write packages/db/src/schema/auth.ts`;
}).pipe(Effect.withSpan("Tasks.authSchema"));

export * as Tasks from "./tasks.ts";

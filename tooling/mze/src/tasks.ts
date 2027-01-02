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

// The workspace `types` condition points into `dist/`, so `tsc` and type-aware
// lint read built declarations and never the source of a package.
const packages = Phase.make("packages", vp.run`--filter './packages/*' build`);

const apps = Phase.make("apps", vp.run`--filter './apps/*' build`).pipe(Phase.after(packages));

const toolingTypes = Phase.make(
  "tooling types",
  Effect.all([vp.run`--filter @mze-store/mze check-types`, Program.run`tsc -p tooling/lint`], {
    concurrency: "unbounded",
    discard: true,
  }),
);

const packageTypes = Phase.make("package types", vp.run`--filter './packages/*' check-types`).pipe(
  Phase.after(packages),
);

const appTypes = Phase.make("app types", vp.run`--filter './apps/*' check-types`).pipe(
  Phase.after(packages),
);

// One run reports every format and lint failure. Type-aware lint reads
// `.medusa/types` while the Medusa type check replaces it, so it waits.
const formatAndLint = Phase.make("format and lint", Program.run`vp check --continue-on-error`).pipe(
  Phase.after(appTypes),
);

const linting = Phase.make("lint", Program.run`vp lint`).pipe(Phase.after(packages));

export const build = Plan.empty.pipe(Plan.add(packages), Plan.add(apps));

export const check = Plan.empty.pipe(
  Plan.add(packages),
  Plan.add(toolingTypes),
  Plan.add(packageTypes),
  Plan.add(appTypes),
  Plan.add(formatAndLint),
);

export const lint = Plan.empty.pipe(Plan.add(packages), Plan.add(linting));

export const format = Program.run`vp fmt`;

const services = Phase.make("services", Effect.asVoid(Services.start));

// These use every processor, and the live tests have time limits. Beside the
// Medusa tests they would finish no sooner, and could time out.
const workspaceTests = Phase.make(
  "workspace tests",
  Effect.gen(function* () {
    yield* Program.at({ env: yield* Services.connection }).run`vp test`;
  }),
).pipe(Phase.after(services, packages));

/**
 * One third of the Medusa test files, in a process of its own.
 *
 * A test flushes the Redis database of its process, so no two processes can share
 * one, and database 0 belongs to `medusa develop`. `.env.test` also makes the ports
 * of the pretend services from this number. PostgreSQL needs no such care: Medusa
 * gives each test file a database with a unique name.
 */
const medusaTests = <const Shard extends 1 | 2 | 3>(shard: Shard) =>
  Phase.make(
    `medusa tests ${shard}/3`,
    Effect.gen(function* () {
      const env = { ...(yield* Services.connection), REDIS_DB: String(shard) };
      yield* Program.at({ env }).run`vp run --filter medusa test:raw ${`--shard=${shard}/3`}`;
    }),
  ).pipe(Phase.after(workspaceTests));

export const test = Plan.empty.pipe(
  Plan.add(services),
  Plan.add(packages),
  Plan.add(workspaceTests),
  Plan.add(medusaTests(1)),
  Plan.add(medusaTests(2)),
  Plan.add(medusaTests(3)),
);

export const testEndToEnd = Program.run`playwright test --config=e2e/playwright.config.ts`;

export const authSchema = Effect.gen(function* () {
  yield* vp.run`--filter @mze-store/db build`;
  yield* vp.run`--filter @mze-store/auth auth:schema`;
  yield* Program.run`vp fmt --write packages/db/src/schema/auth.ts`;
}).pipe(Effect.withSpan("Tasks.authSchema"));

export * as Tasks from "./tasks.ts";

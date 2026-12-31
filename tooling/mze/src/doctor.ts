import { Effect, FileSystem, Match, Runtime, Schema } from "effect";

import { Environment } from "./environment.ts";
import { checkPlatform } from "./host.ts";
import { Portless } from "./portless.ts";
import { help, Problem } from "./problem.ts";
import { Program } from "./program.ts";
import { Repository } from "./repository.ts";
import type { Application } from "./repository.ts";
import { Services } from "./services.ts";
import { Toolchain } from "./toolchain.ts";
import { View } from "./view.ts";

const groups = ["tools", "checkout", "services"] as const;
type Group = (typeof groups)[number];

export const Check = Schema.Struct({
  group: Schema.Literals(groups),
  name: Schema.String,
  finding: Schema.TaggedUnion({
    Passed: { fact: Schema.String },
    Failed: { reason: Schema.String, help: Schema.optionalKey(Schema.String) },
  }),
});
export interface Check extends Schema.Schema.Type<typeof Check> {}
const { Failed, Passed } = Check.fields.finding.cases;

/** Something in this checkout that a person or an agent must correct. */
class Unready extends Schema.TaggedError<Unready, { readonly brand: unique symbol }>()("Unready", {
  reason: Schema.String,
  remedy: Schema.String,
}) {
  override readonly [Runtime.errorExitCode] = 1;
  override get message() {
    return this.reason;
  }
  override get [help]() {
    return this.remedy;
  }
}

/** Runs one probe. Its error already says what is wrong and what to do, so the check only keeps that. */
const check = <E extends Error, R>(
  group: Group,
  name: string,
  probe: Effect.Effect<string, E, R>,
): Effect.Effect<Check, never, R> =>
  Effect.match(probe, {
    onFailure: (error) => {
      const problem = Problem.of(error);
      const reason = problem.reasons.join("\n");
      const remedy = problem.help[0];
      return {
        finding: Failed.make(remedy === undefined ? { reason } : { help: remedy, reason }),
        group,
        name,
      };
    },
    onSuccess: (fact) => ({ finding: Passed.make({ fact }), group, name }),
  });

// Linked worktrees share core.hooksPath, but each one needs its own dispatcher.
// Git skips a missing hook without a warning.
const gitHooks = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const repository = yield* Repository.Service;
  const path = yield* Program.read`git rev-parse --git-path hooks/pre-commit`;
  if (yield* fs.exists(repository.resolve(path))) {
    return "installed";
  }
  return yield* new Unready({
    reason: "Git runs no pre-commit hook here",
    remedy: "Run `bun run mze setup`.",
  });
});

const contract = Effect.fnUntraced(function* (application: Application) {
  const variables = yield* Environment.inspect(application);
  const problems = variables.flatMap(({ name, source }) =>
    Environment.Source.guards.Rejected(source) ? [`${name}: ${source.reason}`] : [],
  );
  if (problems.length === 0) {
    return `${variables.length} variables`;
  }
  return yield* new Unready({
    reason: problems.join("\n"),
    remedy: "Run `bun run mze env` to see where each value comes from.",
  });
});

const services = Effect.gen(function* () {
  const all = yield* Services.status;
  const text = all.map((each) => `${each.service}: ${Services.describe(each)}`).join(", ");
  if (all.every(({ condition }) => Services.Condition.guards.Healthy(condition))) {
    return text;
  }
  return yield* new Unready({ reason: text, remedy: "Run `bun run mze services start`." });
});

/** Without Portless, each probe that uses it has that one reason. */
const withPortless = <A, E, R>(probe: Effect.Effect<A, E, R>, fact: string) =>
  Toolchain.check("portless").pipe(Effect.andThen(probe), Effect.as(fact));

/** Looks at everything that `mze dev` needs, and changes nothing. */
export const run = Effect.all(
  [
    check("tools", "platform", checkPlatform),
    check("tools", "node", Toolchain.check("node")),
    check("tools", "bun", Toolchain.check("bun")),
    check("tools", "docker", Effect.map(Program.read`docker --version`, Toolchain.versionIn)),
    check("tools", "portless", Toolchain.check("portless")),
    check("checkout", "git hooks", gitHooks),
    check("checkout", "storefront environment", contract("storefront")),
    check("checkout", "medusa environment", contract("medusa")),
    check("services", "containers", services),
    check("services", "portless routes", withPortless(Program.read`portless doctor`, "ready")),
    check("services", "medusa address", withPortless(Portless.checkMedusaRoute, "free")),
  ],
  { concurrency: "unbounded" },
).pipe(Effect.withSpan("Doctor.run"));

export const view = View.make({
  groups,
  items: (checks) =>
    checks.map(({ finding, group, name }) => ({
      group,
      name,
      state: Match.valueTags(finding, {
        Failed: ({ help, reason }) => View.bad(reason, help),
        Passed: ({ fact }) => View.fact(fact),
      }),
    })),
  noun: "check",
  result: Schema.Array(Check),
});

export * as Doctor from "./doctor.ts";

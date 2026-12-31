import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Layer, Runtime, Stdio, Stream } from "effect";

import { Environment } from "./environment.ts";
import { Fakes } from "./fakes.ts";
import { applications, Repository } from "./repository.ts";
import type { Application } from "./repository.ts";

interface Contract {
  readonly names: ReadonlyArray<string>;
  readonly shell: ReadonlyArray<string>;
}

const contracts = {
  medusa: {
    names: ["STRIPE_API_KEY", "JWT_SECRET", "LOG_LEVEL", "DB_PORT"],
    shell: ["JWT_SECRET"],
  },
  storefront: { names: ["LOG_LEVEL", "DB_PORT"], shell: [] },
} satisfies Record<Application, Contract>;

/** Stands in for Varlock. It reads no value, and rejects a Stripe key with the wrong start. */
const varlock = (fs: FileSystem.FileSystem, root: string) =>
  Fakes.programs(({ directory, env }) =>
    Effect.gen(function* () {
      const contract: Contract =
        directory === "apps/medusa" ? contracts.medusa : contracts.storefront;
      const stripe = env["STRIPE_API_KEY"];
      const isRejected = stripe !== undefined && !stripe.startsWith("sk_");
      const hasFile = yield* fs.exists(`${root}/${directory}/.env.local`).pipe(Effect.orDie);
      const stdout = JSON.stringify({
        config: Object.fromEntries(
          contract.names.map((name) => [
            name,
            name === "STRIPE_API_KEY"
              ? { isSensitive: true }
              : { isSensitive: false, value: "resolved" },
          ]),
        ),
        errors: isRejected ? { configItems: { STRIPE_API_KEY: "Value must start with sk_" } } : {},
        overrideKeys: contract.shell,
        sources: [
          ...(hasFile ? [{ path: ".env.local", type: "overrides" }] : []),
          { path: ".env.schema", type: "schema" },
        ],
      });
      return isRejected ? yield* Fakes.commandFailed({ stdout }) : stdout;
    }),
  );

/** Runs in a temporary checkout, with `stdin` piped as an agent pipes it. */
const inCheckout = <A, E, R>(
  use: Effect.Effect<A, E, R>,
  options: { readonly stdin?: string; readonly terminal?: boolean } = {},
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "mze-environment-test-" });
    for (const application of applications) {
      yield* fs.makeDirectory(`${root}/apps/${application}`, { recursive: true });
    }
    return yield* use.pipe(
      Effect.provide(
        Layer.mergeAll(
          varlock(fs, root).layer,
          Fakes.output().layer,
          Repository.at(root),
          Stdio.layerTest({
            stdin: Stream.make(new TextEncoder().encode(options.stdin ?? "")),
            stdinIsTerminal: Effect.succeed(options.terminal ?? false),
          }),
        ),
      ),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

const localFile = Effect.fnUntraced(function* (application: Application) {
  const fs = yield* FileSystem.FileSystem;
  const repository = yield* Repository.Service;
  const file = repository.resolve("apps", application, ".env.local");
  return (yield* fs.exists(file)) ? yield* fs.readFileString(file) : undefined;
});

it.effect("names the source of each variable, and never its value", () =>
  inCheckout(
    Effect.gen(function* () {
      yield* Environment.set("LOG_LEVEL");
      const variables = yield* Environment.list;
      expect(variables.filter(({ application }) => application === "medusa")).toEqual([
        {
          application: "medusa",
          name: "STRIPE_API_KEY",
          sensitive: true,
          source: { _tag: "Unset" },
        },
        {
          application: "medusa",
          name: "JWT_SECRET",
          sensitive: false,
          source: { _tag: "Shell" },
        },
        {
          application: "medusa",
          name: "LOG_LEVEL",
          sensitive: false,
          source: { _tag: "File", path: ".env.local" },
        },
        {
          application: "medusa",
          name: "DB_PORT",
          sensitive: false,
          source: { _tag: "Services" },
        },
      ]);
      expect(JSON.stringify(variables)).not.toMatch(/private-value|resolved/);
    }),
    { stdin: "private-value\n" },
  ),
);

it.effect("saves a piped value for every application that declares the variable", () =>
  inCheckout(
    Effect.gen(function* () {
      const saved = yield* Environment.set("LOG_LEVEL");
      expect(saved.map(({ path }) => path)).toEqual([
        "apps/medusa/.env.local",
        "apps/storefront/.env.local",
      ]);
      expect(yield* localFile("medusa")).toBe("LOG_LEVEL='a$b#c'\n");
      expect(yield* localFile("storefront")).toBe("LOG_LEVEL='a$b#c'\n");
    }),
    { stdin: "a$b#c\n" },
  ),
);

it.effect("says when the shell hides the saved value", () =>
  inCheckout(
    Effect.gen(function* () {
      expect(yield* Environment.set("JWT_SECRET")).toMatchObject([{ isShadowed: true }]);
    }),
    { stdin: "secret" },
  ),
);

it.effect("changes no file when the contract rejects the value", () =>
  inCheckout(
    Effect.gen(function* () {
      const error = yield* Effect.flip(Environment.set("STRIPE_API_KEY"));
      expect(error).toMatchObject({ _tag: "ValueRejected", reason: "Value must start with sk_" });
      expect(yield* localFile("medusa")).toBeUndefined();
    }),
    { stdin: "pk_wrong" },
  ),
);

it.effect.each([
  { name: "NOPE", stdin: "x", tag: "VariableUnknown" },
  { name: "DB_PORT", stdin: "x", tag: "VariableOwnedByServices" },
  { name: "LOG_LEVEL", stdin: "", tag: "ValueMissing" },
  { name: "LOG_LEVEL", stdin: "it's", tag: "ValueRejected" },
  { name: "LOG_LEVEL", stdin: "two\nlines", tag: "ValueRejected" },
])("fails with $tag for $name", ({ name, stdin, tag }) =>
  Effect.gen(function* () {
    const error = yield* inCheckout(Effect.flip(Environment.set(name)), { stdin });
    expect(error).toMatchObject({ _tag: tag });
    expect(Runtime.getErrorExitCode(error)).toBe(2);
  }),
);

it.effect("does not wait for stdin in a terminal where the output cannot ask", () =>
  inCheckout(Effect.flip(Environment.set("LOG_LEVEL")), { stdin: "unread", terminal: true }).pipe(
    Effect.map((error) => expect(error).toMatchObject({ _tag: "ValueMissing" })),
  ),
);

it.each([
  { before: "", after: "KEY='new'\n" },
  { before: "OTHER=1", after: "OTHER=1\nKEY='new'\n" },
  { before: "KEY=old\nOTHER=1\n", after: "KEY='new'\nOTHER=1\n" },
  { before: "export KEY = old\n", after: "KEY='new'\n" },
  { before: "MY_KEY=1\n# KEY=2\n", after: "MY_KEY=1\n# KEY=2\nKEY='new'\n" },
])("assigns one name and keeps the rest of $before", ({ before, after }) => {
  expect(Environment.assign(before, "KEY", "new")).toBe(after);
});

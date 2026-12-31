import { expect, it } from "@effect/vitest";
import { NodeServices } from "@effect/platform-node";
import { Effect, FileSystem, Path, Ref, Stdio, Stream } from "effect";

import { ChildCommand } from "./child-command.ts";
import { Environment } from "./environment.ts";
import { Output } from "./output.ts";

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
} satisfies Record<Environment.Application, Contract>;

const varlock = (fs: FileSystem.FileSystem, path: Path.Path) =>
  ChildCommand.Service.of({
    run: () => Effect.die("run was not expected"),
    capture: (spec) =>
      Effect.gen(function* () {
        const cwd = spec.cwd ?? "";
        const contract: Contract =
          path.basename(cwd) === "medusa" ? contracts.medusa : contracts.storefront;
        const stripe = spec.environment?.["STRIPE_API_KEY"];
        // Stands in for the schema rule on this key.
        const rejected = stripe !== undefined && !stripe.startsWith("sk_");
        const hasFile = yield* fs.exists(path.join(cwd, ".env.local")).pipe(Effect.orDie);
        const stdout = JSON.stringify({
          config: Object.fromEntries(
            contract.names.map((name) => [
              name,
              {
                isSensitive: name === "STRIPE_API_KEY",
                value: name === "STRIPE_API_KEY" ? undefined : "resolved",
              },
            ]),
          ),
          errors: rejected ? { configItems: { STRIPE_API_KEY: "Value must start with sk_" } } : {},
          overrideKeys: contract.shell,
          sources: [
            ...(hasFile ? [{ path: ".env.local", type: "overrides" }] : []),
            { path: ".env.schema", type: "schema" },
          ],
        });

        return rejected
          ? yield* new ChildCommand.CommandFailed({
              command: "varlock load",
              exitCode: 1,
              stderr: "",
              stdout,
            })
          : { exitCode: 0, stderr: "", stdout };
      }),
  });

/** Run against a temporary checkout, with `stdin` piped as an agent pipes it. */
const withCheckout = <A, E, R>(
  use: (cwd: string) => Effect.Effect<A, E, R>,
  options: { readonly stdin?: string; readonly terminal?: boolean } = {},
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "mze-environment-test-" });
    for (const application of ["medusa", "storefront"]) {
      yield* fs.makeDirectory(path.join(cwd, "apps", application), { recursive: true });
    }

    const written = yield* Ref.make<ReadonlyArray<Output.Event>>([]);
    const result = yield* use(cwd).pipe(
      Effect.provideService(ChildCommand.Service, varlock(fs, path)),
      Effect.provideService(
        Output.Service,
        Output.Service.of({ write: (event) => Ref.update(written, (all) => [...all, event]) }),
      ),
      Effect.provide(
        Stdio.layerTest({
          stdin: Stream.make(new TextEncoder().encode(options.stdin ?? "")),
          stdinIsTerminal: Effect.succeed(options.terminal ?? false),
          stdoutIsTerminal: Effect.succeed(options.terminal ?? false),
        }),
      ),
    );
    return { events: yield* Ref.get(written), result };
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

const read = (cwd: string, application: Environment.Application) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(cwd, "apps", application, ".env.local");
    return (yield* fs.exists(file)) ? yield* fs.readFileString(file) : undefined;
  });

const save = (cwd: string, name: string, mode: Output.Mode = "human") =>
  Environment.set({ cwd, mode, name });

it.effect("names the source of each item and reports no value", () =>
  Effect.gen(function* () {
    const { events } = yield* withCheckout(
      (cwd) => save(cwd, "LOG_LEVEL").pipe(Effect.andThen(Environment.list(cwd))),
      { stdin: "private-value\n" },
    );
    const items = events.flatMap((event) => (event.event === "environment" ? [event.data] : []));

    expect(items.filter((item) => item.application === "medusa")).toEqual([
      { application: "medusa", name: "STRIPE_API_KEY", origin: "unset", sensitive: true },
      { application: "medusa", name: "JWT_SECRET", origin: "shell", sensitive: false },
      {
        application: "medusa",
        file: ".env.local",
        name: "LOG_LEVEL",
        origin: "file",
        sensitive: false,
      },
      { application: "medusa", name: "DB_PORT", origin: "services", sensitive: false },
    ]);
    expect(JSON.stringify(events)).not.toMatch(/private-value|resolved/);
  }),
);

it.effect("saves a piped value for every application that declares the item", () =>
  withCheckout(
    (cwd) =>
      Effect.gen(function* () {
        yield* save(cwd, "LOG_LEVEL", "json");
        expect(yield* read(cwd, "medusa")).toBe("LOG_LEVEL='a$b#c'\n");
        expect(yield* read(cwd, "storefront")).toBe("LOG_LEVEL='a$b#c'\n");
      }),
    { stdin: "a$b#c\n" },
  ),
);

it.effect("changes no file when the contract rejects the value", () =>
  withCheckout(
    (cwd) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(save(cwd, "STRIPE_API_KEY"));
        expect(error).toMatchObject({ _tag: "ValueRejected", reason: "Value must start with sk_" });
        expect(yield* read(cwd, "medusa")).toBeUndefined();
      }),
    { stdin: "pk_wrong" },
  ),
);

it.effect.each([
  { name: "NOPE", stdin: "x", tag: "UnknownItem" },
  { name: "DB_PORT", stdin: "x", tag: "ItemOwnedByServices" },
  { name: "LOG_LEVEL", stdin: "", tag: "ValueRequired" },
  { name: "LOG_LEVEL", stdin: "it's", tag: "ValueRejected" },
  { name: "LOG_LEVEL", stdin: "two\nlines", tag: "ValueRejected" },
])("fails with $tag for $name", ({ name, stdin, tag }) =>
  withCheckout((cwd) => Effect.flip(save(cwd, name)), { stdin }).pipe(
    Effect.map(({ result }) => expect(result).toMatchObject({ _tag: tag, exitCode: 2 })),
  ),
);

it.effect("never prompts in JSON mode, even in a terminal", () =>
  withCheckout((cwd) => Effect.flip(save(cwd, "LOG_LEVEL", "json")), { terminal: true }).pipe(
    Effect.map(({ result }) => expect(result).toMatchObject({ _tag: "ValueRequired" })),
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

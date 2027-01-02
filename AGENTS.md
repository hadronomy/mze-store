# MZE Store repository guide

Read [`CONTEXT.md`](./CONTEXT.md) before you change code. Use its terms in
code, tests, commits, and documentation. Read [`docs/architecture.md`](./docs/architecture.md)
and the relevant records in [`docs/adr/`](./docs/adr/) before you change a
boundary.

## Toolchain

- Mise pins Node 26.15.1 and Bun 1.5.0 in [`mise.toml`](./mise.toml).
- Bun is the package manager. Node runs Medusa and the other Node processes.
- Vite+ owns formatting, linting, tests, staged checks, and workspace tasks.
- Oxlint and Oxfmt use [`vite.config.ts`](./vite.config.ts).
- Medusa uses Jest for its integration tests. Other workspace tests use Vitest.

## Commands

Run these commands from the repository root:

```sh
bun install --frozen-lockfile
bun run mze setup
bun run mze doctor
bun run dev
bun run mze buy
bun run check
bun run test
bun run mze services start
bun run mze services stop
bun run mze docker up
bun run mze docker down
```

To add a package, create a directory with a `package.json` under `apps/`,
`packages/`, or `tooling/`. Nothing else needs an edit: the workspace globs and
both Dockerfiles name the directories rather than the packages.

Every workspace compiles with TypeScript 7.1. `tooling/mze` runs the same
version through `effect-tsgo tsc`, which adds the Effect diagnostics. Medusa
also installs `@typescript/typescript6`, because its `ts-node` loader needs the
TypeScript 6 library. See
[ADR-0031](docs/adr/0031-one-compiler-for-the-workspace.md).

Vite+ pins Oxlint, Oxfmt, Vite, Rolldown and Vitest as one set. Read the bundled
versions with `vp toolchain`, and update them together with `vite-plus`.

Lint rules come from `@cloudflare/oxlint-config`. `tooling/lint` holds the rules
that it lacks, and loads from source. Each of them needs one wrong example in
`tooling/lint/refused.ts`. When you turn a rule off, say why beside it. See
[ADR-0034](docs/adr/0034-lint-rules-come-from-a-shared-preset.md).

`bun run build`, `bun run check`, and `mze lint` report one row per phase and
keep each task's output unless it fails. Pass `--verbose` for the full output,
or `--json` for the NDJSON event stream. `mze env`, `mze doctor` and
`mze services status` answer with one JSON value instead, and fail if something in
the answer is wrong. See
[ADR-0032](docs/adr/0032-mze-commands-are-values-with-one-output.md).

While you work, `vp test --changed` runs only the Vitest tests that your changes
affect. Run `bun run test` before you finish.

`bun run test` and direct Medusa development need PostgreSQL and Redis. Each
`.env.schema` carries its development values, so a new checkout needs no env file.
Production treats the same items as secret and stops without them. `mze env` lists
each item and its source, never its value. Payments stay off until you save a
Stripe test key with `mze env set STRIPE_API_KEY`. The command asks with hidden
input in a terminal, and reads stdin everywhere else.

Git hooks run the staged checks and the secret scan. Each worktree needs its own
hook dispatcher, so run `vp hooks enable` in a new worktree. `mze doctor` reports
a worktree where Git skips the hook.

## Invariants

- Medusa owns commerce and the Operator admin.
- Better Auth owns Account identity and sessions.
- The Storefront calls the Medusa Store API under `/store/*`.
- The database owns the Territory model after its first Declaration.
- The ERP owns true stock and issues Invoices. Commerce delivers issued Invoices.
- A Cart is mutable. An Order is immutable after placement.
- Do not add a second task runner, formatter, linter, or Git hook manager.

## Generated paths

Do not edit generated output. The root Vite+ config ignores these paths:

- `apps/storefront/dist/`
- `apps/storefront/.vinxi/`
- `apps/storefront/.tanstack/`
- `apps/storefront/.output/`
- `apps/storefront/src/routeTree.gen.ts`
- `apps/medusa/.medusa/`
- `packages/*/dist/`
- `node_modules/` and `.cache/`
- `.vite-hooks/_/`
- `test-results/` and `playwright-report/`

Compose uses the worktree directory as its project name by default. Use
`docker compose port <service> <container-port>` to find a random host port.

The Knip report is not a required check. Run
`bunx knip --no-exit-code --reporter compact` when you
change workspace entries or dependencies. Package builds and package type
checks use the cached Vite+ tasks through `bun run build` and `bun run check`.
Do not add database, migration, seed, test,
development-server, or application-build scripts to cached task definitions.

## Further guidance

- Read [`docs/agents/domain.md`](./docs/agents/domain.md) for the domain map.
- Read [`docs/spanish.md`](./docs/spanish.md) before you write a word that a customer reads.
- Read [`docs/agents/issue-tracker.md`](./docs/agents/issue-tracker.md) before
  you create or update an issue.
- Keep generated files and local environment files out of commits.

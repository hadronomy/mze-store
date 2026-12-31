# Repository workflow audit

I tested commit `75d36c7` on macOS with Node 24.18.1 and Bun 1.3.14 on December 30, 2026.
The [workspace check](../../tooling/mze/src/tasks.ts) passed on a new worktree.
Separate compiler runs found errors in files that the check skips.

## What the compiler sees

I compared the 180 tracked TypeScript files with the files in the compiler programs for the apps, packages, and tooling.
I counted imported files as well as root files. I used the TypeScript 6 compiler API to enumerate files, including those in the TypeScript 7 project.
I applied [Medusa 2.18's backend exclusions](https://github.com/medusajs/medusa/blob/v2.18.0/packages/core/framework/src/build-tools/compiler.ts).
The [Medusa task](../../apps/medusa/package.json) runs a build. It bundles the Operator admin separately.

| Outside the compiler programs     | Files | Probe                                                                   |
| --------------------------------- | ----: | ----------------------------------------------------------------------- |
| CI tests                          |    12 | Five diagnostics in three files                                         |
| Vite configuration and test setup |     8 | No diagnostics                                                          |
| Medusa integration tests          |     7 | One possibly missing Service Zone entry ID                              |
| Operator admin                    |     3 | React type conflicts and a DOM type mismatch under the backend settings |
| Playwright                        |     2 | No diagnostics                                                          |

These counts describe compiler coverage. A test can execute and pass without a compiler ever inspecting its types.

For the 22 files outside Medusa, I tried a no-emit project that extends the [root settings](../../tsconfig.json).
Its inputs were `e2e/**/*.ts`, `tooling/{ci,test,vite}/**/*.ts` (three separate globs), the root Vite configuration, `packages/*/vite.config.ts`, and `tooling/mze/vite.config.ts`.
The shared Vite task helper already enters the Oxlint project through an import.

- [Workspace manifests](../../tooling/ci/dockerfile-workspace-manifests.test.ts#L24) reads a property that a read-only array lacks.
- [Build provenance](../../tooling/ci/verify-provenance-inputs.test.ts#L60) spreads a possibly missing target into three fixtures.
- [Workflow policy](../../tooling/ci/workflows.test.ts#L454) reads the steps of a possibly missing job.

For Medusa, I ran the following probes after the workspace check.

```sh
node_modules/.bin/tsc -p apps/medusa --noEmit
node_modules/.bin/tsc -p apps/medusa/src/admin --noEmit
```

The first probe reported 35 diagnostics. Of these, 33 concern React 18 and 19 types on the same [Operator admin page](../../apps/medusa/src/admin/routes/settings/tax-rate-history/page.tsx).
The other two concern a browser form under Node settings and an [optional ID](../../apps/medusa/integration-tests/http/territory.spec.ts#L354).
The second probe repeated the React errors and reported two missing Node names in the [favicon build plugin](../../apps/medusa/src/admin/favicon.ts).
Do not add the two totals. Give the browser code DOM types and keep the build plugin with Node.
Keep [Medusa's CommonJS output](../adr/0012-the-medusa-backend-is-a-tsc-island.md).

Start with a separate project for the 22 files. Add it to the existing check and fix the five errors.
Then give the Medusa tests and Operator admin their own compiler inputs.
Test the coverage rule by placing a deliberate type error in each group and checking that the command fails.
[Effect separates test inputs](https://github.com/Effect-TS/effect/blob/7c0143158d8ec06cb5bd4b5cc354a71400a803a8/tsconfig.tests.json) where runtime types conflict.

## What a developer waits for

The locked install took 10.91 seconds. The first two runs of `bun run check` took 18.6 and 10.4 seconds.
A third run with `bun run mze check --json` took 9.55 seconds. Its app phase took 7.70 seconds and finished last.
Phases overlap. These are individual local runs.

After the builds, `node_modules/.bin/vp test --run` passed 212 tests in 43 files in 8.34 seconds with Docker offline.
The [full test command](../../tooling/mze/src/tasks.ts) starts PostgreSQL and Redis before Vitest, then runs the Medusa Jest suite.
I did not run Jest. The [Playwright test](../../e2e/storefront.spec.ts) has no assertions.

A proposed `mze test unit` needs to work before the first check. The [global setup](../../tooling/test/global-setup.ts) builds Territory and the database package.
The [Account package tests](../../packages/auth/test/package-exports.test.ts) also load built files. Test this command on a clean checkout.
Keep the full test command in CI. Use [Vite+ filters](https://viteplus.dev/guide/run#filtering) to select packages and their dependents for focused work.

## First use

[Setup](../../tooling/mze/src/setup.ts) installs hooks after it checks tools.
The [guide](../../README.md#development) and [command help](../../tooling/mze/src/cli.ts) still promise to create files.
[Doctor](../../tooling/mze/src/doctor.ts) requires two local files even though [Varlock](../adr/0026-varlock-owns-the-environment-contract.md) can resolve values without them.
One missing Portless executable produced three failures. Docker was installed, but its daemon was unreachable.

Test a worktree with no local files. Report each missing prerequisite once and skip dependent probes.
Preserve read-only diagnostics and keep secrets out of the output. Distinguish the repository doctor from the [React Doctor script](../../package.json).

## Type safety and upgrades

I tried `exactOptionalPropertyTypes`, `noImplicitOverride`, and `noImplicitReturns` together without editing the shared settings.
Territory, design tokens, auth, db, Oxlint and the Storefront passed.
UI reported one diagnostic and mze reported five. The Medusa probe rose from 35 to 41.
[Effect's shared settings](https://github.com/Effect-TS/effect/blob/7c0143158d8ec06cb5bd4b5cc354a71400a803a8/tsconfig.base.json) enable the first two.
[TypeScript distinguishes an omitted field from an explicit undefined value](https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html).
Start with [exact type tests](typescript-contract-tests.md) and [OpenCode's tests for browser imports](https://github.com/anomalyco/opencode/blob/9a16cb39c2575b981fc0405489862e27505d5e47/packages/client/test/import-boundaries.test.ts).
For MZE, inspect the Storefront browser bundle for the [server Account instance](../../packages/auth/src/instance.ts) and database driver.

The registry lists a dependency constraint for each upgrade below. I did not install these versions.

- [effect-machine 0.15.0](https://registry.npmjs.org/@typeonce/effect-machine/0.15.0) pins the current Effect release candidate. [0.48.0](https://registry.npmjs.org/@typeonce/effect-machine/0.48.0) accepts stable Effect 4.
- [@effect/vitest 4.2.3](https://registry.npmjs.org/@effect/vitest/4.2.3) requires Vitest 5. [Vite+ 1.12.0](https://registry.npmjs.org/vite-plus/1.12.0) includes Vitest 5.1.2. Test the toolchain together, including the Vite override and the custom Oxlint plugin.
- [Medusa 2.25.8](https://registry.npmjs.org/@medusajs/medusa/2.25.8) requests React DOM 19. Test the Operator admin separately before revisiting the [TypeScript version split](../adr/0028-mze-pins-typescript-7-for-effect-diagnostics.md).

The [Knip report](../../knip.json) printed Varlock errors for missing Discovered Values.
It also listed the [theme emitter](../../packages/design-tokens/scripts/emit-theme-css.ts) as unused, although the [build](../../packages/design-tokens/vite.config.ts) invokes it.
Correct the entry points before removing dependencies or requiring an empty report.

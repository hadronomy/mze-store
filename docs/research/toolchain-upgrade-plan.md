# Toolchain upgrade plan

Complete, 30 December 2026. The workspace runs on the versions below. The later
sections keep the experiments from revision `75d36c7`, which led to these choices.

| Tool               | Before        | After   |
| ------------------ | ------------- | ------- |
| Node               | 24.18.1       | 26.15.1 |
| Bun                | 1.3.14        | 1.5.0   |
| TypeScript         | 6.0.3 / 7.0.2 | 7.1.2   |
| Vite+              | 0.2.6         | 1.12.0  |
| Vitest             | 4.1.10        | 5.1.2   |
| Oxlint             | 1.75.0        | 1.99.0  |
| Effect             | 4.0.0-rc.109  | 4.2.3   |
| Medusa             | 2.18.0        | 2.25.8  |
| React in the admin | 18.3.1        | 19.3.1  |
| Better Auth        | 1.7.0-rc.4    | 1.7.32  |

## What we adopted

- One compiler for every workspace. See
  [ADR-0031](../adr/0031-one-compiler-for-the-workspace.md).
- `effect-tsgo tsc` in place of a patched binary. Two new Effect rules are errors.
- The native Oxlint plugin API and the TypeScript 7.1 module resolver.
- `vp check --continue-on-error`, so one run reports format and lint failures.
- `vp hooks enable` in setup, and a doctor check for a worktree without a hook.
- Vitest type assertions for the Province code union and the phase events.
- The Vitest benchmark fixture and JSON reporter.
- `Stdio.stderrIsTerminal`, and `exitStatus` for commands that a signal stops.

## Problems that the test suites did not report

- Vite+ 1.x no longer creates `.vite-hooks/pre-commit`, and Git ignored the whole
  directory. A new clone had no commit checks. The script is now committed.
- Varlock stops a response that contains a sensitive value. The local database
  password was `password`, a word in the admin bundle, so the admin page stayed
  blank. The default is now `mze-local-postgres`. The container smoke tests load
  the admin script.
- The import fix removed the escape from `'../shared/it\'s'` and broke the string.
  The rule now leaves an escaped specifier alone.
- Better Auth 1.7 removed the `issuer` column. The migration stops if it finds an
  Account that did not sign up with a password.

## Initial phase experiments

The [code comparison](phase-models.md) describes the selected design and earlier options. The table implementation is out of scope.

The initial experiments used four reporter methods. A dash means the reporter must reject the event immediately and write nothing. A skipped phase has no elapsed time.

| Current state | Start   | Skip    | Succeed   | Fail   |
| ------------- | ------- | ------- | --------- | ------ |
| Queued        | Running | Skipped | —         | —      |
| Running       | —       | —       | Succeeded | Failed |
| Succeeded     | —       | —       | —         | —      |
| Failed        | —       | —       | —         | —      |
| Skipped       | —       | —       | —         | —      |

I ran the same 72 `mze` tests on each of the four implementations below. All passed. Separately, I checked all 20 pairs with the table, Effect Machine plans and XState pure transitions. Each model allowed the same four changes. The library models left the state unchanged for the other 16 pairs. The reporter must handle this result.

| Implementation                                                                                                                                                               | What it buys us                                                                                                                    | Decision                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript table and Effect `Ref`                                                                                                                                            | One line per event. The compiler checks that the table covers every reporter method. A source-state check catches repeated events. | Rejected. The caller still chooses completion events independently of the result.                                                                                       |
| [Effect Machine 0.48.0](https://effect-machine.typeonce.dev/changelog/) with `Machine.planInitial` and `Machine.plan`                                                        | Schema-backed states, model exploration and explicit targets without a running actor. Version 0.15.0 already had the planning API. | Consider this if a future workflow requires an explicit statechart.                                                                                                     |
| Effect Machine 0.48.0 with `LocalMachine.start`                                                                                                                              | Scoped lifetime, a mailbox and state subscriptions.                                                                                | The reporter already has a single writer. Waiting for an unreachable state can hang.                                                                                    |
| [XState 6.0.0-beta.16](https://www.npmjs.com/package/xstate/v/6.0.0-beta.16) with [@xstate/effect 1.0.0-beta.7](https://www.npmjs.com/package/@xstate/effect/v/1.0.0-beta.7) | Scoped actors, Effect services, test clocks, tracing and invoked work. The adapter is experimental.                                | Use when the machine owns a deadline, approval, cancellation or retry. Pure XState transitions also work without the adapter. I tested the pure API on the matrix only. |

The XState trial used `setupEffect`, `createEffectActor` and `sendAndAwait`. A premature Fail returned Queued. Skip while running returned Running. A second Start also returned Running. That last result passes a destination-only check. Sending Fail to an already finished actor returned `ActorStoppedError`. An acknowledgement alone cannot tell the reporter to emit a row.

## Other choices that affect daily work

### Lint rules and import resolution

The pinned fork supplies `Rule.defineOnce`, `Visitor.onSync` and `FileContext`. The [published effect-oxlint 0.5.1](https://www.npmjs.com/package/effect-oxlint/v/0.5.1) lacks those exports. Use the same native plugin API as the other ten local rules. Try `defineRule` and `definePlugin` from `vite-plus/lint/plugins` with its corresponding test helpers. Keep the actual `vp lint --fix` tests. A rule unit test cannot detect fixes from another enabled rule.

[TypeScript 7.1](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/) exposes `API.parseConfigFile` and `createModuleResolver` through `typescript/sync`. Both `~/spain` and `~/spain.js` resolved to the real `spain.ts` file. [oxc-resolver](https://github.com/oxc-project/oxc-resolver) 11.25.1 needed explicit extensions for the first case and an extension alias for the second. It recognizes query suffixes. Prefer the compiler resolver if it passes the fixture suite and visitor benchmark. Preserve suffixes such as `?raw` when rewriting.

The first compiler API port improved the plugin result from 6 to 16 of 21 passing tests. Five still failed. One checked pinned versions, two checked diagnostic sets and two checked automatic fixes. One actual diff removed unrelated `void` expressions. The plugin also had 16 TypeScript errors, including removed `baseUrl` and incompatible AST types. Align the plugin types with the bundled Oxlint, inspect each diff and verify a second fix changes nothing. Update version assertions only after the behavior checks pass.

### Runner, tests and CLI

- Use Vite+ 1.12.0 with core 8.4.5000, Vite 8.4.5, Rolldown 1.5.1, Vitest 5.1.2, Oxlint 1.99.0 and Oxfmt 0.84.0. Confirm the installed versions with `vp toolchain --json`. Keep Jest for Medusa integration tests.
- The migrator missed the [task factories](../../tooling/vite/package-tasks.ts). Moving `input` and `output` under `cache` gave seven successful package builds and seven cache hits on the next run. Check `vp run --dry-run --json` after changing a source file, a shared config and a dependency. Keep service and database operations uncached.
- [Vitest 5](https://viteplus.dev/guide/vitest-v5) removes the old benchmark API. Changing `--outputJson` to `--reporter=json --outputFile` unblocked migration. The [visitor benchmark](../../tooling/oxlint/test/visitor.bench.ts) still needs all three workloads ported and its output checked by CI.
- Move the three Effect packages to 4.2.3. Update the CLI and process imports and the `Config`, `Argument` and `Flag` constructors. Five tests exposed a behavior change. Optional Boolean flags now need `Flag.withDefault(false)`. In particular, test commands that require explicit approval.
- Use `Stdio.stderrIsTerminal` and keep stderr width detection. Test redirected streams independently. Try `TestTerminal` for prompts and `exitStatus` for signals before adding a terminal framework. Preserve the existing output contract.
- With the CLI, cache and CI policy edits, `vp test --run packages tooling/ci tooling/mze` passed 191 tests in 38 files. This includes the 72 command tests. The plugin tests ran separately.

### TypeScript and Effect diagnostics

Four alternating local runs of `tsc --noEmit` on the unchanged Storefront gave these elapsed times. They exclude Medusa and all other workspace tasks.

| Compiler | Runs in ms             | Median in ms |
| -------- | ---------------------- | -----------: |
| 6.0.3    | 1815, 1419, 1592, 1267 |       1505.5 |
| 7.1.2    | 258, 174, 161, 159     |        167.5 |

- [TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) brings the native compiler, parallel checking and emit, updated watch mode and editor support. Start with automatic worker counts. Measure memory during parallel Vite+ tasks before tuning. Check removed options, JavaScript inference and Unicode template literal types in public declarations.
- [7.1](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/) adds sync and async APIs, snapshots, file systems and module resolution. Use the sync API in the lint rule. Check distributive type parameters and DOM declarations with positive and negative type tests. Leave ambient import attributes, source-phase Wasm imports, dynamic import rewriting controls and experimental WASI support for consumers that need them.
- [Effect](https://github.com/Effect-TS/effect/blob/7c0143158d8ec06cb5bd4b5cc354a71400a803a8/package.json) runs `effect-tsgo tsrs -b` and separate TSTyche tests. [OpenCode](https://github.com/anomalyco/opencode/blob/9a16cb39c2575b981fc0405489862e27505d5e47/package.json) separates the native compiler from the TypeScript 6 library. Its alias layout did not fix Medusa 2.18.0 in the Bun trial.
- [@effect/tsgo](https://github.com/Effect-TS/tsgo/blob/main/README.md) 0.81.1 ran `effect-tsgo tsc@7.1.2 --noEmit` without the install-time patch. Prefer this explicit command for `mze`. Confirm editor parity and offline CI before deleting the hook. Avoid running the same diagnostics again through `effect-tsgo vp check`.
- The schema grew from 95 to 162 diagnostics. The default run returned exit code 2 with 168 unstable API warnings. Setting only `unstableApiUsage` to `suggestion` in `tooling/mze` restored exit code 0. Review the 15 missing brand suggestions for nominal errors. Prioritize `apiStabilityLeak`, `missingConcurrencyOption` and `yieldInCallArgument`. Test with a deliberate violation to prove CI still rejects errors.

<details>
<summary>All 67 diagnostic names added since 0.36.5</summary>

`acquireReleaseDisposable`, `allOfMapToForEach`, `apiStabilityLeak`, `catchAllTagDispatchToCatchTag`, `catchConditionalRefailToCatchIf`, `catchDieToOrDie`, `catchIfTagToCatchTag`, `catchRefailToTapError`, `effectSleepZeroToYieldNow`, `effectSucceedWithUndefined`, `effectTryWithoutCatch`, `emptySchemaStructInTool`, `errorPayloadShadowsName`, `experimentalApiUsage`, `failCauseToConstructor`, `flatMapConditionalToFilterOrFail`, `flatMapIdentityToFlatten`, `flatMapIgnoredParamToAndThen`, `flatMapMapToZipWith`, `flatMapProvideServiceToProvideServiceEffect`, `flatMapToTap`, `forLoopPushToForEach`, `globalJson`, `globalJsonInEffect`, `manualMetricTapToTrack`, `mapConstToAs`, `mapMapErrorToMapBoth`, `mapSomeCatchNoSuchElement`, `mapSomeToAsSome`, `matchBooleanToIsSuccess`, `matchEffectToMapBoth`, `matchEffectToMatch`, `matchToResultOrOption`, `missingConcurrencyOption`, `noStaticLayerOnService`, `obsoleteMatchImport`, `obsoleteSchemaImport`, `onExitFailureToOnError`, `optionMatchBooleanToPredicate`, `optionMatchToCombinator`, `optionMatchToFromOption`, `preferBarrelImport`, `preferEffectArray`, `preferEffectNumber`, `preferEffectRecord`, `preferEffectString`, `preferNamespaceImport`, `preferSchemaTaggedError`, `preferSucceedSomeOrNone`, `promiseAllInEffect`, `promiseRaceInEffect`, `provideLayerSucceedToProvideService`, `provideMergeAllToArray`, `raceFirstWithSleepToTimeout`, `reexportBarrelImport`, `reexportNamespaceImport`, `resultMatchToFromResult`, `runOfExitToRunExit`, `schemaClassMissingBrand`, `schemaClassObjectLiteral`, `schemaSync`, `sqlTaggedRowTypeToSqlSchema`, `suspendFailToFailSync`, `timeoutCatchTagToTimeoutOrElse`, `typeUnionToSchemaUnion`, `unstableApiUsage`, `yieldInCallArgument`.

</details>

### Medusa and the Storefront

The [Medusa 2.25.8 CLI](https://github.com/medusajs/medusa/blob/v2.25.8/packages/cli/medusa-cli/cli.js) and [compiler](https://github.com/medusajs/medusa/blob/v2.25.8/packages/core/framework/src/build-tools/compiler.ts) built the backend and Operator admin in the trial. Preserve the current production build shape. Evaluate bundling and development reload separately.

- Align the Medusa packages at 2.25.8, UI at 4.3.15, React and React DOM at 19.3.1, their types at 19.3.4 and 19.3.0, and SWC core at 1.16.32. The generated admin imported `@medusajs/cloud`. The trial added it directly without enabling a service. Check the generated imports on a fresh install.
- The workspace used TypeScript 7.1.2. Medusa's `ts-node` 10.9.2 still needed a TypeScript 6 compiler library. A Medusa-only dev dependency on `"@typescript/typescript6": "npm:typescript@6.0.3"` worked in the trial. Confirm resolution after a clean frozen install. Check which executable each workspace runs.
- The Storefront built after aligning TanStack React Query at 5.107.1 to remove conflicting Query Core types. Review the remaining PostHog peer, HMR and Rolldown directive warnings.
- Direct Medusa type checks reported 35 errors on the baseline and eight after the trial upgrade. Six tests pass the removed `inApp` option. One Geo Zone ID can be undefined. One Operator admin form uses a conflicting `FormData` type. Resolve all eight before accepting the build.

## Release checks

These checks passed on macOS with Docker, on disposable services:

- `bun run check`, `bun run build`, `bun run test` and the plugin benchmark.
- Both container images, built and started on an empty database.
- The Storefront home page, the Operator sign-in and the Tax Rate History page in Chrome.
- The Account migration, with a password Account and with an external identity.

The staged secret scan still rejects this change. It matches the development
placeholders for `JWT_SECRET`, `COOKIE_SECRET` and `BETTER_AUTH_SECRET`, which the
schemas and `docker-compose.yml` commit on purpose. Varlock 1.16.1 reports the same
lines on revision `75d36c7`. Varlock has no exception for a single line.

These checks remain: a CI run on Linux, editor feedback from TypeScript 7, and
Cart to Order placement. The browser suite has no flows yet.

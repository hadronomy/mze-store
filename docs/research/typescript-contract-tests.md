# TypeScript contract tests

A type contract test asks the compiler to prove what an API accepts or returns.
Start with the inferred Province code union and the types that `Phase.run`
returns. Both fit the existing `check-types` tasks.

## Preserve the exact Province code union

Effect v4 tests that `Schema.Literals(["a", "b", "c"])` keeps the exact
literal tuple and the exact union on both sides of the codec. The equality
test catches a missing valid literal as well as a wider type.
[Effect v4 literal schema tests](https://github.com/Effect-TS/effect-smol/blob/3a1128c7684e04d34d9f541f77adaac38a513056/packages/effect/typetest/schema/Literals.tst.ts#L4-L21)

Territory already tests runtime membership and rejects invalid `ProvinceCode`
assignments at compile time. Add `expectTypeOf` from `vite-plus/test` to the
existing two-Province fixture. Assert that the Zod schema from
`createProvinceCodeSchema` infers exactly `"pt-20" | "pt-30"`. The small
fixture tests inference without copying all 52 Spanish codes. The current
Node export tests cover runtime loading of the ESM and CommonJS builds.
[Territory tests](../../packages/territory/test/spain.test.ts) ·
[Package export tests](../../packages/territory/test/package-exports.test.ts)

## Assert the Effect error and service types

Effect v4 tests that `forkScoped` followed by `Fiber.join` preserves the
success and error types and adds `Scope` to the required services. It compares
the whole inferred `Effect` type.
[Effect v4 `forkScoped` test](https://github.com/Effect-TS/effect-smol/blob/3a1128c7684e04d34d9f541f77adaac38a513056/packages/effect/typetest/Effect.tst.ts#L603-L609)

In `tooling/mze`, build a one-node graph that fails with
`ChildCommand.CommandFailed`. Use `expectTypeOf` from `@effect/vitest` to
assert that `Phase.run` keeps that exact error and requires only
`ChildCommand.Service`. The assertion needs no child process. An intended
change to the error or required services needs a matching test update.
[Phase runner](../../tooling/mze/src/phase.ts) ·
[Child command service](../../tooling/mze/src/child-command.ts)

## Compile invalid calls without running them

OpenCode puts valid `LayerNode` calls and calls with missing dependencies in
a function that its runtime test never calls. Its CI type-checks that test
file. An `@ts-expect-error` line passes if any compiler error occurs there, so
pair each rejected call with a nearly identical valid call.
[OpenCode layer tests](https://github.com/anomalyco/opencode/blob/1e7bf77ac1da756c0fe261b2cff316e0466bdcc1/packages/core/test/effect/layer-node/layer-node-types.test.ts#L19-L67) ·
[Fixture use](https://github.com/anomalyco/opencode/blob/1e7bf77ac1da756c0fe261b2cff316e0466bdcc1/packages/core/test/effect/layer-node/layer-node-types.test.ts#L263-L265) ·
[Test project](https://github.com/anomalyco/opencode/blob/1e7bf77ac1da756c0fe261b2cff316e0466bdcc1/packages/core/tsconfig.tests.json#L11-L12) ·
[Core scripts](https://github.com/anomalyco/opencode/blob/1e7bf77ac1da756c0fe261b2cff316e0466bdcc1/packages/core/package.json#L26-L30) ·
[CI type check](https://github.com/anomalyco/opencode/blob/1e7bf77ac1da756c0fe261b2cff316e0466bdcc1/.github/workflows/check.yml#L33-L35)

Use the same pattern for `Output.write`. Pass a fresh `phase-skipped` event
with only a phase name in `data`. Repeat the call with `data.elapsedMillis`
added and require a compiler error. This covers the event shape at the call
site.
[Output event types](../../tooling/mze/src/output.ts)

## Run the assertions in `mze check`

Both packages pass `tsc --noEmit` with their installed compilers, TypeScript
6.0.3 for Territory and 7.0.2 with `@effect/tsgo` for `mze`. Use the existing
`package types` and `tooling types` phases to enforce the assertions. Effect
v4 runs TSTyche in a separate CI step to test across compiler versions. That
adds a runner and more compiler runs. MZE can test with each package's current
compiler.
[MZE check phases](../../tooling/mze/src/tasks.ts#L71-L93) ·
[ADR-0028](../adr/0028-mze-pins-typescript-7-for-effect-diagnostics.md) ·
[Effect v4 CI](https://github.com/Effect-TS/effect-smol/blob/3a1128c7684e04d34d9f541f77adaac38a513056/.github/workflows/check.yml#L28-L39)

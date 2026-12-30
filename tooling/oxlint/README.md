# Local Oxlint rules

## Path alias lint rule

`hadronomy/prefer-tilde-imports` keeps imports local to a source surface:

- Use `./` when the importer and target are in the same directory.
- Use `~/` when the target is in another directory of the same source surface.
- Use `@mze-store/*` when the target is in another workspace package.

The rule finds the nearest `tsconfig.json` for each importer. It reads the effective `~/*` path mapping through the TypeScript API, including JSONC, `extends`, nested configs, and ordered path targets. A project without a `~/*` mapping is outside the rule scope.

The rule checks ESM imports and exports, TypeScript import types and import-equals declarations, static `import()`, and unshadowed `require()` and `require.resolve()` calls. It ignores computed module names.

Fixes use TypeScript module resolution and a filesystem fallback. The rule changes a module specifier only when the replacement resolves to the same file. It keeps query strings, fragments, quote style, and import attributes.

Run the checks with:

```sh
vp lint
vp lint --fix
vp test --run tooling/oxlint/test/index.test.ts
```

Use a named lint suppression for a rare exception. Vite+ reports unused suppressions and rejects blanket `eslint-disable` comments.

Oxlint JavaScript plugins are an alpha API. The CLI integration test protects this local plugin from upstream API changes. Keep the local plugin packages on the same current `@oxlint/plugins` version.

The rule uses the native `createOnce` API from `@oxlint/plugins`. The plugin entry point only maps that rule to its Oxlint name.

The directory is a private workspace package. Run these commands from the repository root:

```sh
vp run --filter @mze-store/oxlint build
vp run --filter @mze-store/oxlint check-types
vp run --filter @mze-store/oxlint test
```

Vite+ packs the plugin as ESM with declarations. The root lint config loads `@mze-store/oxlint` after the package build.

Import the compiled project rule when another tool needs its value:

```ts
import { preferTildeImportsRule } from "@mze-store/oxlint/rules";
```

## Baseline contract

`test/baseline.test.ts` runs the fixture through the real `vp lint` command.
It records one diagnostic and one fix for each supported module reference.
It also records the input byte count. The test uses local files, installed
packages, and no secrets or network access.

The first fix must match the complete expected file. A second fix must report
no change. Computed imports and a locally shadowed `require` must stay unchanged.
The filename test supplies a virtual filename and a different physical filename.
Module resolution must use the physical filename.

Run the baseline with:

```sh
vp test --run tooling/oxlint/test/baseline.test.ts
```

## Host version

Vite+ hosts the plugin with its bundled Oxlint. `test/certification.test.ts` reads
that version from `vp toolchain --json` and requires the same version of
`@oxlint/plugins`.

## Performance benchmark

`test/visitor.bench.ts` measures three workloads: a batch of 10,000 package
imports that the rule ignores, one directory import that it resolves, and the
complete Vite+ consumer fixture. Vitest records the mean, percentiles, relative
margin of error, and sample count.

Run the benchmark with:

```sh
vp test bench tooling/oxlint/test/visitor.bench.ts
```

CI publishes the JSON report as an informational artifact. Benchmark
results do not block a pull request. The hosted runner does not provide a fixed
CPU model, so an absolute timing limit is not a portable code contract.

Run the complete certification with:

```sh
vp run --filter @mze-store/oxlint build
vp test --run tooling/oxlint/test/certification.test.ts tooling/oxlint/test/baseline.test.ts tooling/oxlint/test/index.test.ts
vp lint --fix
bun run check
```

The package [changelog](./CHANGELOG.md) records the release contract.

## Generic anti-slop rules

The root Vite+ config loads the bundled plugin from `tooling/oxlint/anti-slop/index.ts`.
It enables all ten `anti-slop/*` rules at error level. The generic dictionary
rules replace the removed broad-record rule.

Keep the copied plugin source under `tooling/oxlint/anti-slop`. Update the copy
through the `install-anti-slop` skill when the bundled rules change.

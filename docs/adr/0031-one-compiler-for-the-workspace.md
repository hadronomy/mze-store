# One compiler for the workspace

This decision replaces
[ADR-0028](0028-mze-pins-typescript-7-for-effect-diagnostics.md), which kept two
TypeScript majors because the lint plugin and Medusa could not leave TypeScript 6.
TypeScript 7.1 now ships a compiler API, and Medusa supports TypeScript 7 from
2.22.4.

## Decision

The catalog pins `typescript@7.1.2` for every workspace.

- `tooling/mze` runs `effect-tsgo tsc --noEmit`. This command adds the Effect
  diagnostics without a change to `node_modules`, so the package needs no
  install hook.
- `tooling/oxlint` resolves modules through `typescript/sync`. It uses the native
  `@oxlint/plugins` API, and the `effect-oxlint` fork is gone.
- `apps/medusa` installs `@typescript/typescript6` for `ts-node`, which loads the
  backend source and needs the TypeScript 6 library. Its own type checks use 7.1.

Vite+ pins Oxlint, Oxfmt, Vite, Rolldown and Vitest as one set. `@oxlint/plugins`
must equal the bundled Oxlint. A test compares them.

## Effect diagnostics

`mze` turns two rules into errors. `schemaClassMissingBrand` stops one error class
from standing in for another with the same fields. `missingConcurrencyOption`
makes the author choose between sequential and concurrent work.

`unstableApiUsage` and `apiStabilityLeak` are off. They protect the consumers of a
published library. `mze` is private, and the catalog pins Effect exactly.

## Consequences

- One `tsc` version applies to every workspace, so the package that runs a command
  no longer decides which compiler checks it.
- `ts-node` keeps one TypeScript 6 library in the install. Remove it when Medusa
  stops using `ts-node`.
- An Effect update can bring new diagnostics. Read them before you raise the pin.

## Related

- [ADR-0012](0012-the-medusa-backend-is-a-tsc-island.md): the Medusa backend still
  compiles to CommonJS, file by file.
- [Upgrade plan and measurements](../research/toolchain-upgrade-plan.md)

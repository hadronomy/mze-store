# Upstream

- Source: https://github.com/dmmulroy/anti-slop, `skills/install-anti-slop/assets/anti-slop`
- Commit: `63dbb09f73438e550a6991dc6d778f979ffbf183` (2026-11-20)
- License: MIT, in `LICENSE`

`rules/`, `shared/` and `effect/` are copies. `index.ts` is ours.

## Differences from the source

- Each file imports `vite-plus/lint/plugins`, not `@oxlint/plugins`. Vite+ gives
  the version that matches its own Oxlint.
- `propertyName` in `effect/shared/tagged-values.ts` also accepts an
  `ObjectMethodProperty`, which Oxlint 1.99 separates from `ObjectProperty`.

## Rules that the preset has

`@cloudflare/oxlint-config` already brings the other general rules, under the
name `quality`. This directory holds only the rules that it lacks.

## Update

1. Compare the commit above with the new one, and read the changes.
2. Copy the files that this directory holds, and apply the differences again.
3. Run `bun run mze lint`. It fails in `../refused.ts` if a rule no longer finds
   its example.
4. If the preset now has one of these rules, delete the copy.

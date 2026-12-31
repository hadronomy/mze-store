# Lint rules come from a shared preset

This decision replaces
[ADR-0024](0024-oxlint-is-a-private-vite-package.md), which made our Oxlint
plugin a package with its own build.

## Decision

`@cloudflare/oxlint-config` gives the general rules. It refuses `any` where a
value crosses a function, a promise that nobody handles, and most of the
anti-slop patterns that this repository copied before.

`tooling/lint` holds only what the preset lacks:

```text
tooling/lint/
├── anti-slop/     copies from dmmulroy/anti-slop: 3 general and 5 Effect rules
├── faults.ts      our own rule
└── refused.ts     one wrong example for each rule
```

These are plain source files with the standard Oxlint shape. Vite+ loads them
directly, and gives the plugin API that matches its Oxlint. There is no package,
no build before lint, and no version to keep equal.

### Each rule has a wrong example

An unused disable comment is an error. `refused.ts` breaks each rule once below
such a comment, so lint fails if a rule stops working. This replaces a test
suite for the rules, and it runs with each lint.

### A rule that does not fit is off, with its reason

`vite.config.ts` turns a rule off beside a comment that says why. The largest
cases are:

- `import/no-self-import` and `import/no-namespace`: a module of `mze` exports
  itself as a namespace, such as `Plan`.
- The Effect rules do not read tests. A test states the exact value that it
  expects, `_tag` included.
- `quality/no-known-value-widening` and `quality/no-object-parameters` are on,
  although the preset turns them off.

### Imports use the native rule

`import/no-relative-parent-imports` replaces `prefer-tilde-imports`, a rule of 480
lines. The native rule cannot fix an import, and accepts `~/` for a file in the
same directory. That is a small cost for no code.

## What the preset found

- `createDb` had the type `any` for each consumer. Its inferred type names a type
  of `pg`, and the packer wrote `any` instead of an error.
- The tax routes answered with values of type `any`. They now have the type of
  the query.
- Medusa merged its own Vite config with a copy of itself, so the admin loaded
  each of its plugins twice.

## Considered options

- **Oxlint categories alone.** They have no opinion on `any`, and an Oxlint update
  can change what they contain.
- **All copied rules, without a preset.** That is 1,700 lines that somebody else
  already maintains.
- **`Rule.make`, a rule that holds its own right and wrong examples.** It is one
  more shape to learn. `refused.ts` gives the same proof with the standard one.

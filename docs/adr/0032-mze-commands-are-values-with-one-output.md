# mze commands are values with one output

This decision replaces the graph interface and module boundaries of
[ADR-0030](0030-phase-progress-follows-the-work.md). The scheduler rules stay the
same. It also replaces the `Renderer`, `ChildCommand` and reporter modules that
[ADR-0023](0023-effect-supervises-repository-commands.md) and
[ADR-0027](0027-batch-commands-report-phase-rows.md) describe.

## Decision

### A plan is a set of phases

A phase is a value. It names its work and points at the phases before it. A plan
adds phases one at a time:

```ts
const packages = Phase.make("packages", vp.run`--filter './packages/*' build`);
const apps = Phase.make("apps", vp.run`--filter './apps/*' build`).pipe(Phase.after(packages));

const build = Plan.empty.pipe(Plan.add(packages), Plan.add(apps));
```

The type of a plan holds the set of its names. `Plan.add` compiles only when the
new name is not in the set and every needed name is. Thus a plan has no repeated
row, no missing dependency and no cycle, and the scheduler checks none of these.
One case remains for the runtime: two different phases with one name. `Plan.add`
throws for it when the module loads.

### An answer is a value and a view

A command either answers a question or does work.

| Kind   | Commands                                                        | `--json`                 |
| ------ | --------------------------------------------------------------- | ------------------------ |
| Answer | `env`, `env set`, `doctor`, `services start`, `services status` | One JSON value on stdout |
| Work   | All others                                                      | NDJSON events, version 4 |

An answer returns a value with a Schema. Its `View` gives each thing a state: ok,
notice or bad. A bad state needs a reason. `mze` draws the picture for a terminal,
one complete line for each thing in a pipe, or the encoded value. A command fails
if its answer holds a bad state, so the exit code and the picture always agree.

Stdout belongs to the answer. Progress, notes and the lines that say that work
started or ended go to stderr. A failure always goes to stderr.

### An error explains itself

Each error class holds its message, its exit code and at most one instruction.
There is no central table of messages. `Run.reported` shows each error one time.

Text that a program prints is input, so a format that `mze` cannot read is a typed
error. `doctor` then reports it as one failed check and completes the report.

### A program is a template

```ts
const vp = Program.within`vp run --log grouped`;
yield * vp.run`--filter './packages/*' build`;
```

There is no shell. Each `${value}` is one argument. A template throws on shell
syntax before it makes an Effect. A `Redacted` argument reaches the program and
stays hidden in messages and events. `Repository` supplies the directory, so no
command takes a `cwd`.

## Module boundaries

- `Phase` and `Plan` depend only on Effect.
- `Program` starts processes and turns their results into typed errors.
- `Text` gives meaning to a span. Only its `paint` function knows colors.
- `Terminal` knows the width, the colors and the writing of each stream.
- `Rows` draws a running plan. `View` draws an answer. Both give lines of `Text`.
- `Output` chooses between a person and a machine. No command knows which.

## Consequences

- `mze services ports` is gone. `mze services status` shows health and ports.
- The NDJSON version is `4`. An event is a tagged union, and the Schema that
  encodes it also decodes it in the live tests.
- When the reader of a pipe leaves, `mze` stops with code 141 and reports nothing.
- A new command supplies a value or an Effect. It writes no output code.

## Rejected alternatives

- **A builder with `.phase(name, options)`.** Dependencies are strings there, and
  a phase cannot stand alone or belong to two plans.
- **A graph found from its last nodes.** It needs no `add`, but a repeated name is
  only visible at runtime, and the order of the rows follows the search.
- **One table that maps errors to help.** Each new error needs an edit in two
  places, and the compiler finds a missing entry only in one of them.

## Related

- ADR-0023 — Effect supervises repository commands. Its exit codes still apply.
- ADR-0026 — Varlock owns the environment contract that `mze env` shows.
- ADR-0027 — batch commands report phase rows. The rows look the same.
- ADR-0030 — phase progress follows the work. Its scheduler rules still apply.

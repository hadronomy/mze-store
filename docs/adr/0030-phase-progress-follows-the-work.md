# Phase progress follows the work

> **ADR-0032 replaces the graph interface and the module boundaries.** The
> scheduler rules below still apply.

This decision replaces the state machine and reporting interface in
[ADR-0029](0029-mze-phases-become-a-graph-and-effect-machine-models-their-state.md).
The output version and renderer lifetime stay the same.

## Decision

`Phase.run(graph, report)` owns the lifecycle of the graph. The caller supplies
one observer. The scheduler announces the plan, waits for each dependency and
either runs or skips each node. A node that runs reports its actual result.
There is no public handle for starting or finishing a phase separately.

`Phase.all` visits shared nodes once per graph. It rejects cycles and duplicate
names on distinct nodes. Node identity controls scheduling. The name identifies
a row in the terminal and the NDJSON stream.

In `mze check`, type-aware lint waits for the application type checks.
Medusa replaces its generated declarations during the build. Oxlint reads
those files through the Medusa TypeScript configuration even when its own
file scan excludes generated paths. Package and application type checks
can still run concurrently.

Each run allocates its own completion signals. A node releases dependent work
after its last report. A separate `Deferred<never, E>` stores the first typed
failure. The scheduler records it before reporting that failure, so slow output
cannot let another waiting phase start. Work already admitted can finish.
The graph returns the first error after its fibers settle.

`Effect.result` captures typed failures. Interruption and defects still unwind
the graph. If the observer fails, execution stops. The renderer handles a closed
terminal locally. The output writer propagates delivery errors.

## Module boundaries

- `Phase` depends only on Effect. It owns graph construction, execution, the
  progress union and the fiber-local phase name.
- `Tasks` connects the observer to the optional renderer and required output
  writer. `ChildCommand` reads the current phase when it emits a child chunk.
- `Renderer` owns the terminal and its finalizers. `Output` owns NDJSON v3.
  Both read the same progress value. Neither reads a clock to time a phase.

`Effect.timed` measures the work with a monotonic clock. The measured interval
excludes dependency waits and progress writes. The start event carries zero.
A skipped phase has no duration.

## Consequences

The graph collects the errors and services of all reachable phases. The
observer can add its own errors and services. A command author can compose
phases without annotating the combined type.

The scheduler is the only source of progress. Statechart inspection and a
mailbox add no behavior to this one-shot workflow. Reconsider them if a phase
can accept commands from another source while it runs.

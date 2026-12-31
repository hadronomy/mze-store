import { Context, Data, Deferred, Duration, Effect, Option, Pipeable, Result } from "effect";

/** Child output inherits its phase through the fiber, even when siblings run concurrently. */
export const Current = Context.Reference<Option.Option<string>>(
  "@mze-store/tooling/Phase/current",
  {
    defaultValue: Option.none,
  },
);

export interface Node<out E, out R> extends Pipeable.Pipeable {
  readonly name: string;
  readonly effect: Effect.Effect<void, E, R>;
  readonly dependencies: ReadonlyArray<Node<E, R>>;
}

export const make = <E, R>(name: string, effect: Effect.Effect<void, E, R>): Node<E, R> => ({
  name,
  effect,
  dependencies: [],
  ...Pipeable.Prototype,
});

/** The dependency orders work without passing a value to the next phase. */
export const after =
  <E2, R2>(dependency: Node<E2, R2>) =>
  <E, R>(self: Node<E, R>): Node<E | E2, R | R2> => ({
    ...self,
    dependencies: [...self.dependencies, dependency],
  });

export interface Graph<out E, out R> {
  readonly nodes: ReadonlyArray<Node<E, R>>;
}

/** Shared dependencies run once. Distinct nodes cannot share a name in the output stream. */
export function all<Nodes extends ReadonlyArray<Node<unknown, unknown>>>(
  ...roots: Nodes
): Graph<Effect.Error<Nodes[number]["effect"]>, Effect.Services<Nodes[number]["effect"]>>;
export function all(...roots: ReadonlyArray<Node<unknown, unknown>>): Graph<unknown, unknown> {
  type Member = Node<unknown, unknown>;
  const nodes: Array<Member> = [];
  const byName = new Map<string, Member>();
  const visiting = new Set<Member>();

  const visit = (node: Member) => {
    if (visiting.has(node)) throw new Error(`Phase.all: cycle at "${node.name}"`);
    const existing = byName.get(node.name);
    if (existing === node) return;
    if (existing !== undefined) {
      throw new Error(`Phase.all: two different phases are both named "${node.name}"`);
    }
    byName.set(node.name, node);
    visiting.add(node);
    for (const dependency of node.dependencies) visit(dependency);
    visiting.delete(node);
    nodes.push(node);
  };
  for (const root of roots) visit(root);
  return { nodes };
}

export const names = (graph: Graph<unknown, unknown>): ReadonlyArray<string> =>
  graph.nodes.map((node) => node.name);

export type Progress = Data.TaggedEnum<{
  Planned: { readonly phases: ReadonlyArray<string> };
  Started: { readonly phase: string };
  Skipped: { readonly phase: string };
  Succeeded: { readonly phase: string; readonly elapsedMillis: number };
  Failed: { readonly phase: string; readonly elapsedMillis: number };
}>;
export const Progress = Data.taggedEnum<Progress>();

/**
 * The first typed failure stops new work. Admitted siblings finish before
 * the caller receives the original error. A broken observer aborts the run.
 */
export const run = Effect.fn("Phase.run")(function* <E, R, E2, R2>(
  graph: Graph<E, R>,
  report: (progress: Progress) => Effect.Effect<void, E2, R2>,
): Effect.fn.Return<void, E | E2, R | R2> {
  yield* report(Progress.Planned({ phases: names(graph) }));
  // A single assignment records the first error and closes admission for the graph.
  const failure = yield* Deferred.make<never, E>();
  const gates = new Map<Node<E, R>, Deferred.Deferred<void>>();
  for (const node of graph.nodes) gates.set(node, yield* Deferred.make<void>());

  const gate = (node: Node<E, R>) => {
    const found = gates.get(node);
    if (found === undefined) throw new Error(`Phase.run: missing dependency "${node.name}"`);
    return found;
  };

  const runNode = Effect.fn("Phase.runNode")(function* (node: Node<E, R>) {
    const phase = node.name;
    yield* Effect.annotateCurrentSpan("phase", phase);
    for (const dependency of node.dependencies) yield* Deferred.await(gate(dependency));

    if (yield* Deferred.isDone(failure)) {
      yield* report(Progress.Skipped({ phase }));
    } else {
      yield* report(Progress.Started({ phase }));
      // Stop admission before a slow reporter can let another phase start.
      const [elapsed, result] = yield* node.effect.pipe(
        Effect.provideService(Current, Option.some(phase)),
        Effect.tapError((error) => Deferred.fail(failure, error)),
        Effect.result,
        Effect.timed,
      );
      const elapsedMillis = Math.round(Duration.toMillis(elapsed));
      yield* report(
        Result.isFailure(result)
          ? Progress.Failed({ phase, elapsedMillis })
          : Progress.Succeeded({ phase, elapsedMillis }),
      );
    }

    // A dependent's first event must follow its dependency's final event.
    yield* Deferred.succeed(gate(node), undefined);
  });

  yield* Effect.forEach(graph.nodes, runNode, { concurrency: "unbounded", discard: true });
  if (yield* Deferred.isDone(failure)) return yield* Deferred.await(failure);
});

export * as Phase from "./phase.ts";

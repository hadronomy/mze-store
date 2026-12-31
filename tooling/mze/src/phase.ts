import type { Effect } from "effect";
import { Context, Option, Pipeable } from "effect";

/** Child output inherits its phase through the fiber, even when siblings run concurrently. */
export const Current = Context.Reference<Option.Option<string>>("mze/Phase/Current", {
  defaultValue: Option.none,
});

/**
 * Named work, and the phases that must finish before it.
 *
 * A dependency is the phase itself and not its name, so an unknown one is an
 * undefined variable, and a cycle is a `const` that reads a later `const`.
 */
export interface Phase<out Name extends string, out Needs extends string, out E, out R>
  extends Pipeable.Pipeable {
  readonly name: Name;
  readonly needs: ReadonlyArray<Phase<Needs, string, unknown, unknown>>;
  readonly work: Effect.Effect<void, E, R>;
}

export type Any = Phase<string, string, unknown, unknown>;

export const make = <const Name extends string, E, R>(
  name: Name,
  work: Effect.Effect<void, E, R>,
): Phase<Name, never, E, R> => ({ name, needs: [], work, ...Pipeable.Prototype });

/**
 * Orders work after other phases, without a value from them.
 *
 * ```ts
 * const packages = Phase.make("packages", vp.run`--filter './packages/*' build`);
 * const apps = Phase.make("apps", vp.run`--filter './apps/*' build`).pipe(Phase.after(packages));
 * ```
 */
export const after =
  <const Before extends ReadonlyArray<Any>>(...before: Before) =>
  <Name extends string, Needs extends string, E, R>(
    self: Phase<Name, Needs, E, R>,
  ): Phase<Name, Needs | Before[number]["name"], E, R> => ({
    ...self,
    needs: [...self.needs, ...before],
  });

export * as Phase from "./phase.ts";

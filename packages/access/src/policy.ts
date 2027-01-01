import { Result } from "effect";
import type { Access } from "./access";

/** What each group can do, by the name of the group. */
export type Policy<Id extends string = string> = Readonly<Record<string, ReadonlyArray<Id>>>;

/** What a new policy gives to one group, and what it takes away. */
export interface Change<Id extends string = string> {
  readonly group: string;
  readonly gives: ReadonlyArray<Id>;
  readonly takes: ReadonlyArray<Id>;
}

export interface Rules {
  /** The group that can always do everything, so that nobody can lock the shop. */
  readonly owners: string;
}

/** Completes each role, and gives everything to the owners. */
export const settle = <Id extends string>(
  access: Access<Id>,
  { owners }: Rules,
  policy: Policy<string>,
): Policy<Id> =>
  Object.fromEntries(
    [...new Set([...Object.keys(policy), owners])].map((group) => [
      group,
      group === owners ? access.ids : access.role(policy[group] ?? []),
    ]),
  );

/** The difference, for the groups that change. Put it on `before` and you have `after`. */
export const diff = <Id extends string>(
  before: Policy<Id>,
  after: Policy<Id>,
): ReadonlyArray<Change<Id>> =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((group) => {
    const old = new Set(before[group]);
    const next = new Set(after[group]);
    const change = {
      group,
      gives: [...next.difference(old)],
      takes: [...old.difference(next)],
    };
    return change.gives.length + change.takes.length === 0 ? [] : [change];
  });

/**
 * Checks a new policy before it starts. An Operator cannot give an Ability that
 * they do not have: otherwise “change this page” would be the same as “do everything”.
 */
export const review = <Id extends string>(
  access: Access<Id>,
  rules: Rules,
  {
    before,
    after,
    by,
  }: { readonly before: Policy<Id>; readonly after: Policy<string>; readonly by: Iterable<Id> },
): Result.Result<{ policy: Policy<Id>; changes: ReadonlyArray<Change<Id>> }, string> => {
  const policy = settle(access, rules, after);
  const changes = diff(before, policy);
  const held = new Set(by);
  const tooMuch = changes.flatMap(({ gives }) => gives).find((id) => !held.has(id));

  return tooMuch === undefined
    ? Result.succeed({ policy, changes })
    : Result.fail(
        `You cannot give “${access.get(tooMuch).title}”, because you do not have it yourself.`,
      );
};

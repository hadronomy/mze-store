import { Duration } from "effect";
import type { Ability } from "./ability";
import type { Access } from "./access";
import type { Policy } from "./policy";

/** An Ability that one person has for a short time. Times are in epoch milliseconds. */
export interface Loan<Id extends string = string> {
  readonly ability: Id;
  readonly until: number;
}

/** Somebody who asks: a person with their groups, or a program with its key. */
export interface Holder<Id extends string = string> {
  readonly groups: ReadonlyArray<string>;
  /** What they have by themselves, such as the Abilities of a key. */
  readonly own: ReadonlyArray<Id>;
  readonly loans: ReadonlyArray<Loan<Id>>;
  /**
   * When they last used their passkey, in epoch milliseconds. A program cannot use
   * one: the Operator who gave it the Ability did, so its proof is `Infinity`.
   */
  readonly provedAt: number;
}

class Permission<out Id extends string> {
  readonly _tag = "Granted";
  // Without a private part, any object with the same fields would pass as a permission.
  readonly #ability: Id;
  constructor(ability: Id) {
    this.#ability = ability;
  }
  get ability(): Id {
    return this.#ability;
  }
}

/**
 * The proof that somebody can do this. Only `decide` makes one, so a function that
 * takes a `Granted<"orders.refund">` cannot run before the check.
 */
export type Granted<Id extends string = string> = Permission<Id>;

export interface Refused<Id extends string = string> {
  readonly _tag: "Refused";
  readonly missing: Id;
  /** The groups that can, so that the message says whom to ask. */
  readonly holders: ReadonlyArray<string>;
}

/** They can, but must use the passkey again first. */
export interface Stale<Id extends string = string> {
  readonly _tag: "Stale";
  readonly ability: Id;
}

export type Decision<Id extends string = string> = Granted<Id> | Refused<Id> | Stale<Id>;

/** Everything that somebody can do at this moment. */
export const roleOf = <Id extends string>(
  access: Access<Id>,
  policy: Policy<Id>,
  { groups, own, loans }: Omit<Holder<Id>, "provedAt">,
  now: number,
): ReadonlyArray<Id> =>
  access.role([
    ...groups.flatMap((group) => policy[group] ?? []),
    ...own,
    ...loans.flatMap(({ ability, until }) => (until > now ? [ability] : [])),
  ]);

/** Decides about one Ability. The order of groups, loans and rules changes nothing. */
export const decide = <Id extends string, Asked extends Id>(
  access: Access<Id>,
  policy: Policy<Id>,
  holder: Holder<Id>,
  { id, proof }: Pick<Ability<Asked>, "id" | "proof">,
  now: number,
): Decision<Asked> => {
  if (!roleOf(access, policy, holder, now).includes(id)) {
    return {
      _tag: "Refused",
      missing: id,
      holders: Object.keys(policy).filter((group) => policy[group]?.includes(id)),
    };
  }
  return proof !== undefined && now - holder.provedAt > Duration.toMillis(proof)
    ? { _tag: "Stale", ability: id }
    : new Permission(id);
};

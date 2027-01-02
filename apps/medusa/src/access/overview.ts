import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { AccessResponse, GroupAccess, LoanAccess, PersonAccess, ProgramAccess } from "./types";
import { ACCESS_MODULE } from "~/modules/access";
import type { StoredLoan, StoredOperator, StoredProgram } from "~/modules/access/service";
import { policyOn, readPolicy } from "./policy";
import { Shop } from "./shop";
import { OWNERS } from "./start";

/** An Ability that nobody used for so long is probably not needed. */
const LONG = 90 * 86_400_000;

/** Everything on the Access page: the groups, the people, the Loans and the Programs. */
export async function readAccess(container: MedusaContainer): Promise<AccessResponse> {
  const access = container.resolve(ACCESS_MODULE);
  const longAgo = new Date(Date.now() - LONG);
  const [policy, then, groups, operators, loans, programs, uses, keys, { data: users }] =
    await Promise.all([
      readPolicy(container),
      policyOn(container, longAgo),
      access.listAccessGroups({}, { order: { created_at: "ASC" } }),
      access.listAccessOperators(),
      access.listAccessLoans({ until: { $gt: new Date() } }, { order: { until: "ASC" } }),
      access.listAccessPrograms(),
      access.listAccessUses({ used_at: { $gt: longAgo } }, { select: ["who_id", "ability"] }),
      container
        .resolve(Modules.API_KEY)
        .listApiKeys({ type: "secret" }, { order: { created_at: "ASC" } }),
      container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "user",
        fields: ["id", "email", "first_name", "last_name"],
      }),
    ]);

  const userOf = new Map(operators.map(({ id, user_id }) => [id, user_id]));
  const members = new Map<string, ReadonlyArray<string>>();
  for (const { name, members: ids } of groups) {
    const people = ids.flatMap((id) => userOf.get(id) ?? []);
    members.set(name, [...(members.get(name) ?? []), ...people]);
  }
  const names = new Map(users.map((user) => [user.id, nameOf(user)]));
  const ofUser = new Map(operators.map((operator) => [operator.user_id, operator]));

  const groupAccess = (name: string): GroupAccess => {
    const people = members.get(name) ?? [];
    const used = new Set(
      uses.flatMap(({ who_id, ability }) => (people.includes(who_id) ? [ability] : [])),
    );
    const abilities = policy.groups[name] ?? [];
    return {
      name,
      abilities,
      is_owners: name === OWNERS,
      unused:
        name === OWNERS
          ? []
          : abilities.filter((id) => then?.[name]?.includes(id) === true && !used.has(id)),
      people,
    };
  };

  return {
    version: policy.version,
    // The owners come last, because there is nothing to change.
    groups: [...new Set([...Object.keys(policy.groups), ...members.keys()])]
      .toSorted((one, other) => Number(one === OWNERS) - Number(other === OWNERS))
      .map(groupAccess),
    people: users.map((user) => personAccess(user, ofUser.get(user.id))),
    loans: loans.flatMap((loan) => loanAccess(loan, names)),
    programs: keys.flatMap((key) =>
      key.revoked_at
        ? []
        : programAccess(
            key,
            programs.find(({ api_key_id }) => api_key_id === key.id),
            names,
          ),
    ),
  };
}

interface User {
  readonly id: string;
  readonly email: string;
  readonly first_name?: string | null;
  readonly last_name?: string | null;
}

/** How the admin calls an Operator. */
export const nameOf = ({ email, first_name, last_name }: User) =>
  [first_name, last_name].filter(Boolean).join(" ") || email;

const personAccess = (user: User, operator: StoredOperator | undefined): PersonAccess => ({
  id: user.id,
  name: nameOf(user),
  email: user.email,
  from: operator ? "pocket-id" : "password",
  is_active: operator?.is_active ?? true,
  seen_at: operator?.seen_at?.toISOString() ?? null,
});

/** A Loan of an Ability that the code does not know any more gives nothing, so nobody sees it. */
const loanAccess = (
  { id, user_id, ability, until, given_by }: StoredLoan,
  names: ReadonlyMap<string, string>,
): ReadonlyArray<LoanAccess> =>
  Shop.ids
    .filter((one) => one === ability)
    .map((one) => ({
      id,
      user_id,
      ability: one,
      until: until.toISOString(),
      given_by: names.get(given_by) ?? "Somebody who left",
    }));

interface Key {
  readonly id: string;
  readonly title: string;
  readonly redacted: string;
  readonly last_used_at: Date | string | null;
  readonly created_at: Date | string;
}

const time = (moment: Date | string) => new Date(moment).toISOString();

const programAccess = (
  key: Key,
  program: StoredProgram | undefined,
  names: ReadonlyMap<string, string>,
): ProgramAccess => ({
  id: key.id,
  name: key.title,
  hint: key.redacted,
  abilities: program ? Shop.role(program.abilities) : [],
  until: program?.until.toISOString() ?? null,
  used_at: key.last_used_at ? time(key.last_used_at) : null,
  given_by: program ? (names.get(program.given_by) ?? "Somebody who left") : null,
  created_at: time(key.created_at),
});

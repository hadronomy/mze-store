import { Clock, Eye } from "@medusajs/icons";
import { Button, Text } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";
import { Shop } from "../../../access/shop";
import type { AbilityId } from "../../../access/shop";
import type { GroupAccess, LoanAccess, PersonAccess } from "../../../access/types";
import { ACCESS, useAccessChange } from "../../lib/access";
import type { AccessEditor } from "../../lib/access";
import { sdk } from "../../lib/client";
import { formatDate } from "../../lib/format";
import { PRESS } from "../catalog/motion";
import { canLend, LendForm } from "./lend-form";
import { useLook } from "./look-bar";

const LINK =
  "txt-compact-small text-ui-fg-subtle hover:text-ui-fg-base focus-visible:shadow-borders-focus shrink-0 rounded-sm outline-none transition-colors disabled:text-ui-fg-disabled";

/** The people of one group. Pocket ID decides who they are; a Loan is what this page can add. */
export function People({
  editor: { access, held, changes },
  group: { name, is_owners: isOwners, people: ids },
}: {
  editor: AccessEditor;
  group: GroupAccess;
}): ReactNode {
  const look = useLook("/orders");
  const inGroups = new Set(access.groups.flatMap(({ people }) => people));
  const people = access.people.filter(
    ({ id, from }) => ids.includes(id) || (isOwners && from === "password"),
  );
  const nowhere = access.people.filter(
    ({ id, from, is_active: isActive }) => from === "pocket-id" && isActive && !inGroups.has(id),
  );

  return (
    <div className="min-w-0 px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <Text size="small" leading="compact" weight="plus">
            {name}
          </Text>
          <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1">
            From Pocket ID
          </Text>
        </div>
        {!isOwners && (
          <Button
            size="small"
            variant="secondary"
            className={PRESS}
            disabled={changes.length > 0}
            title={changes.length > 0 ? "Save first, and then look." : undefined}
            isLoading={look.isPending || look.isSuccess}
            onClick={() => look.mutate(name)}
          >
            <Eye />
            Look as {name}
          </Button>
        )}
      </div>
      {people.length === 0 ? (
        <Text size="small" className="text-ui-fg-subtle text-pretty pt-4">
          Nobody is in this group. Add people in Pocket ID.
        </Text>
      ) : (
        <ul className="divide-y pt-2">
          {people.map((person) => (
            <Person
              key={person.id}
              person={person}
              loans={access.loans.filter(({ user_id }) => user_id === person.id)}
              has={isOwners ? Shop.ids : (held.groups[name] ?? [])}
            />
          ))}
        </ul>
      )}
      {nowhere.length > 0 && (
        <Text size="small" className="text-ui-fg-subtle text-pretty border-t pt-3">
          In no group: {nowhere.map((person) => person.name).join(", ")}. They can sign in, and see
          nothing.
        </Text>
      )}
    </div>
  );
}

const lastSeen = ({ from, is_active: isActive, seen_at: seenAt }: PersonAccess) => {
  if (from === "password") {
    return "Signs in with a password";
  }
  if (!isActive) {
    return "Closed in Pocket ID";
  }
  return seenAt === null ? "Did not sign in yet" : `Signed in ${inSentence(formatDate(seenAt))}`;
};

/** “today” in the middle of a sentence, and “Mar 12” as it is. */
const inSentence = (day: string) => day.replace(/^[TY]/u, (first) => first.toLowerCase());

function Person({
  person,
  loans,
  has,
}: {
  person: PersonAccess;
  loans: ReadonlyArray<LoanAccess>;
  has: ReadonlyArray<AbilityId>;
}): ReactNode {
  const [isGiving, setIsGiving] = useState(false);
  const end = useAccessChange(
    ({ id }: LoanAccess) => sdk.client.fetch(`${ACCESS}/loans/${id}`, { method: "DELETE" }),
    ({ ability }) => `${person.name} does not have “${Shop.get(ability).title}” any more.`,
  );
  const choices = Shop.ids.filter(
    (id) => canLend(id) && !has.includes(id) && !loans.some(({ ability }) => ability === id),
  );
  const canGive = person.from === "pocket-id" && person.is_active && choices.length > 0;

  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-x-4">
        <div className="min-w-0">
          <Text
            size="small"
            leading="compact"
            weight="plus"
            className="truncate"
            title={person.email}
          >
            {person.name}
          </Text>
          <Text size="xsmall" className="text-ui-fg-subtle tabular-nums">
            {lastSeen(person)}
          </Text>
        </div>
        {canGive && !isGiving && (
          <button type="button" className={LINK} onClick={() => setIsGiving(true)}>
            Give for a short time
          </button>
        )}
      </div>
      {loans.map((loan) => (
        <div key={loan.id} className="flex items-start gap-x-2 pt-2">
          <Clock className="text-ui-fg-muted mt-0.5 size-3.5 shrink-0" />
          <Text size="small" leading="compact" className="min-w-0 flex-1 text-pretty">
            {Shop.get(loan.ability).title}{" "}
            <span className="text-ui-fg-subtle">until {inSentence(formatDate(loan.until))}</span>
          </Text>
          <button
            type="button"
            className={LINK}
            disabled={end.isPending}
            onClick={() => end.mutate(loan)}
          >
            End now
          </button>
        </div>
      ))}
      {isGiving && (
        <LendForm person={person} choices={choices} onClose={() => setIsGiving(false)} />
      )}
    </li>
  );
}

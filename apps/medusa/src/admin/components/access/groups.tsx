import { useState } from "react";
import type { ReactNode } from "react";
import { Shop } from "../../../access/shop";
import type { AbilityId } from "../../../access/shop";
import type { AccessEditor } from "../../lib/access";
import { useCan } from "../../lib/me";
import { plural } from "../../lib/format";
import { Grid, OnLoan } from "./grid";
import { MenuCopy } from "./menu-copy";
import { People } from "./people";

/** What each Operator Group can do, beside what its people see. */
export function Groups({ editor }: { editor: AccessEditor }): ReactNode {
  const { access, before, held, toggle } = editor;
  const [chosen, setChosen] = useState<string>();
  const group = access.groups.find(({ name }) => name === chosen) ?? access.groups[0];
  const names = new Map(access.people.map(({ id, name }) => [id, name]));
  const canChange = useCan("settings.access");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] @4xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Grid
        label="Operator Group"
        columns={access.groups.map(({ name, is_owners: isOwners, people, unused }) => ({
          id: name,
          name,
          note: plural(people.length, "person", "people"),
          held: isOwners ? Shop.ids : (held.groups[name] ?? []),
          before: isOwners ? Shop.ids : (before.groups[name] ?? []),
          refusal: () =>
            isOwners
              ? `${name} can always do everything, so that nobody can lock the shop.`
              : canChange
                ? undefined
                : "You cannot change this.",
          noteOf: (ability: AbilityId) => {
            const loan = access.loans.find(
              (one) => one.ability === ability && people.includes(one.user_id),
            );
            return loan ? (
              <OnLoan name={names.get(loan.user_id) ?? "Somebody"} />
            ) : (
              unused.includes(ability) && "no use in 90 days"
            );
          },
        }))}
        selected={group?.name ?? ""}
        onSelect={setChosen}
        onToggle={(name, ability) => toggle("groups", name, ability)}
      />
      {group && (
        <div className="grid border-t @xl:grid-cols-[13.5rem_minmax(0,1fr)] @4xl:grid-cols-1 @4xl:content-start @4xl:border-l @4xl:border-t-0">
          <div className="border-b @xl:border-b-0 @xl:border-r @4xl:border-b @4xl:border-r-0">
            <MenuCopy
              name={group.name}
              held={group.is_owners ? Shop.ids : (held.groups[group.name] ?? [])}
              isOwner={group.is_owners}
            />
          </div>
          <People key={group.name} editor={editor} group={group} />
        </div>
      )}
    </div>
  );
}

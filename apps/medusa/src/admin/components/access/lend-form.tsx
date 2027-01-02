import { Button, Select } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";
import { Shop } from "../../../access/shop";
import type { AbilityId } from "../../../access/shop";
import type { PersonAccess } from "../../../access/types";
import { ACCESS, useAccessChange } from "../../lib/access";
import { sdk } from "../../lib/client";
import { formatDate } from "../../lib/format";
import { PRESS } from "../catalog/motion";

/** The last moment of a day, as the clock of the Operator counts it. */
const endOfDay = (days: number): string => {
  const day = new Date();
  day.setDate(day.getDate() + days);
  day.setHours(23, 59, 0, 0);
  return day.toISOString();
};

const ENDS = [0, 7, 30];
const byWords = (days: number) =>
  days === 0 ? "until tonight" : `until ${formatDate(endOfDay(days))}`;

/** Gives one person one more Ability, with an end. */
export function LendForm({
  person,
  choices,
  onClose,
}: {
  person: PersonAccess;
  choices: ReadonlyArray<AbilityId>;
  onClose: () => void;
}): ReactNode {
  const [ability, setAbility] = useState<string>();
  const [days, setDays] = useState(7);
  const lend = useAccessChange(
    (chosen: string) =>
      sdk.client.fetch(`${ACCESS}/loans`, {
        method: "POST",
        body: { user_id: person.id, ability: chosen, until: endOfDay(days) },
      }),
    () => `${person.name} has it ${byWords(days)}.`,
  );

  return (
    <form
      className="grid grid-cols-2 gap-2 pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (ability !== undefined) {
          lend.mutate(ability, { onSuccess: onClose });
        }
      }}
    >
      <div className="col-span-2">
        <Select size="small" value={ability ?? ""} onValueChange={setAbility}>
          <Select.Trigger autoFocus aria-label={`What ${person.name} can do for a short time`}>
            <Select.Value placeholder="Choose an Ability" />
          </Select.Trigger>
          <Select.Content>
            {Shop.areas.map(({ name, abilities }) => {
              const own = abilities.filter(({ id }) => choices.includes(id));
              return (
                own.length > 0 && (
                  <Select.Group key={name}>
                    <Select.Label>{name}</Select.Label>
                    {own.map(({ id, title }) => (
                      <Select.Item key={id} value={id}>
                        {title}
                      </Select.Item>
                    ))}
                  </Select.Group>
                )
              );
            })}
          </Select.Content>
        </Select>
      </div>
      <Select size="small" value={`${days}`} onValueChange={(value) => setDays(Number(value))}>
        <Select.Trigger aria-label="How long">
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {ENDS.map((end) => (
            <Select.Item key={end} value={`${end}`}>
              {byWords(end)}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
      <div className="flex justify-end gap-x-2">
        <Button size="small" variant="secondary" type="button" className={PRESS} onClick={onClose}>
          Cancel
        </Button>
        <Button
          size="small"
          type="submit"
          className={PRESS}
          disabled={ability === undefined}
          isLoading={lend.isPending}
        >
          Give
        </Button>
      </div>
    </form>
  );
}

export const canLend = (id: AbilityId): boolean => Shop.get(id).canLend;

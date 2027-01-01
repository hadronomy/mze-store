import { Button, Prompt, Text } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";
import { Shop } from "../../../access/shop";
import type { ProgramAccess } from "../../../access/types";
import { ACCESS, useAccessChange } from "../../lib/access";
import type { AccessEditor } from "../../lib/access";
import { sdk } from "../../lib/client";
import { formatDate, formatMoment } from "../../lib/format";
import { PRESS } from "../catalog/motion";
import { Grid } from "./grid";
import { LastDay } from "./last-day";
import { NewKey } from "./new-key";

const isOver = ({ until }: ProgramAccess) => until === null || Date.parse(until) <= Date.now();

const noteOf = (program: ProgramAccess) => {
  if (isOver(program)) {
    return "Does not work";
  }
  return program.used_at === null ? "Not used yet" : `Used ${formatDate(program.used_at)}`;
};

/** What each key can do. It is the same table as the one of the groups, because it is the same question. */
export function Programs({ editor }: { editor: AccessEditor }): ReactNode {
  const { access, before, held, toggle } = editor;
  const [chosen, setChosen] = useState<string>();
  const [isMaking, setIsMaking] = useState(false);
  const program = access.programs.find(({ id }) => id === chosen) ?? access.programs[0];
  const newKey = (
    <Button size="small" variant="secondary" className={PRESS} onClick={() => setIsMaking(true)}>
      New key
    </Button>
  );

  return (
    <>
      {program ? (
        <>
          <Grid
            label="Program"
            corner={newKey}
            columns={access.programs.map((one) => ({
              id: one.id,
              name: one.name,
              note: noteOf(one),
              held: held.programs[one.id] ?? [],
              before: before.programs[one.id] ?? [],
              refusal: (ability) =>
                Shop.get(ability).canLend ? undefined : "Only a person can have this.",
            }))}
            selected={program.id}
            onSelect={setChosen}
            onToggle={(id, ability) => toggle("programs", id, ability)}
          />
          <Facts key={program.id} program={program} />
        </>
      ) : (
        <div className="flex flex-col items-center gap-y-4 px-6 py-16 text-center">
          <div>
            <Text size="small" leading="compact" weight="plus">
              No program has a key
            </Text>
            <Text size="small" className="text-ui-fg-subtle mt-1 max-w-sm text-balance">
              Give a key to a label printer or to a report. Each key has its own Abilities and an
              end.
            </Text>
          </div>
          {newKey}
        </div>
      )}
      {/* Outside of both states: the first key changes the page while its secret is still on screen. */}
      <NewKey isOpen={isMaking} onClose={() => setIsMaking(false)} onMade={setChosen} />
    </>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }): ReactNode => (
  <div className="min-w-0">
    <dt className="txt-compact-xsmall text-ui-fg-subtle">{name}</dt>
    <dd className="txt-compact-small mt-1.5 flex min-h-7 items-center tabular-nums">{children}</dd>
  </div>
);

function Facts({ program }: { program: ProgramAccess }): ReactNode {
  const { id, name, hint, abilities, until, used_at: usedAt, given_by: by } = program;
  const keep = useAccessChange(
    (day: Date) =>
      sdk.client.fetch(`${ACCESS}/programs/${id}`, {
        method: "POST",
        body: { abilities, until: day.toISOString() },
      }),
    (day) => `“${name}” works until ${formatDate(day.toISOString())}.`,
  );
  const end = useAccessChange(
    () => sdk.client.fetch(`${ACCESS}/programs/${id}`, { method: "DELETE" }),
    () => `The key of “${name}” does not work any more.`,
  );

  return (
    <dl className="grid grid-cols-2 items-start gap-x-6 gap-y-4 border-t px-6 py-4 @3xl:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
      <Fact name="Key">
        <span className="truncate">{hint}</span>
      </Fact>
      <Fact name="Last used">{usedAt === null ? "Never" : formatMoment(usedAt)}</Fact>
      <Fact name="Made by">{by ?? "Before this page"}</Fact>
      <Fact name="Ends">
        <LastDay
          label={`The last day of “${name}”`}
          value={until === null ? null : new Date(until)}
          isDisabled={keep.isPending || abilities.length === 0}
          onChange={(day) => keep.mutate(day)}
        />
      </Fact>
      <div className="col-span-2 self-center @3xl:col-span-1">
        <Prompt>
          <Prompt.Trigger asChild>
            <Button size="small" variant="secondary" className={PRESS} isLoading={end.isPending}>
              End the key
            </Button>
          </Prompt.Trigger>
          <Prompt.Content>
            <Prompt.Header>
              <Prompt.Title>End the key of “{name}”?</Prompt.Title>
              <Prompt.Description>
                The program stops at once. Nobody can bring this key back.
              </Prompt.Description>
            </Prompt.Header>
            <Prompt.Footer>
              <Prompt.Cancel>Cancel</Prompt.Cancel>
              <Prompt.Action onClick={() => end.mutate()}>End the key</Prompt.Action>
            </Prompt.Footer>
          </Prompt.Content>
        </Prompt>
      </div>
    </dl>
  );
}

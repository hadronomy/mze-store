import { ExclamationCircle } from "@medusajs/icons";
import { Button, Prompt, Text, clx } from "@medusajs/ui";
import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import { useBeforeUnload, useBlocker } from "react-router-dom";
import type { Change } from "../lib/changes";
import { PRESS } from "./catalog/motion";

/** Lines that fit before the bar covers too much of the page. */
const LINES = 3;

/** Slides in from the edge that it sits on. A browser without the rule shows it at once. */
const ENTER =
  "motion-safe:transition-[translate,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:[@starting-style]:translate-y-3 motion-safe:[@starting-style]:opacity-0";

const Line = ({ what, before, after }: Change): ReactNode => (
  <li className="flex flex-wrap gap-x-2">
    <Text size="small" weight="plus">
      {what}
    </Text>
    {before !== undefined && (
      <Text size="small" className="text-ui-fg-muted tabular-nums" asChild>
        <del>{before}</del>
      </Text>
    )}
    <Text size="small" className="tabular-nums">
      {after}
    </Text>
  </li>
);

interface SaveBarProps {
  readonly editor: {
    readonly changes: ReadonlyArray<Change>;
    readonly problems: ReadonlyArray<string>;
    readonly discard: () => void;
    readonly save: () => void;
    readonly isSaving: boolean;
  };
}

/** Says what a save would change, or what keeps it from happening. */
export function SaveBar({
  editor: { changes, problems, discard, save, isSaving },
}: SaveBarProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const isLong = changes.length > LINES + 1;
  const shown = isLong && !isOpen ? changes.slice(0, LINES) : changes;

  return (
    <section
      aria-label="Changes that are not saved"
      className={clx(
        "bg-ui-bg-component shadow-elevation-flyout sticky bottom-3 z-10 mx-auto flex w-full max-w-2xl flex-col gap-x-6 gap-y-3 rounded-xl py-3 pl-5 pr-3 md:flex-row md:items-end",
        ENTER,
      )}
    >
      <div className="min-w-0 flex-1 self-center">
        <ul className="max-h-[40vh] overflow-y-auto">
          {shown.map((change, place) => (
            <Line key={`${place} ${change.what}`} {...change} />
          ))}
        </ul>
        {isLong && (
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
            className="txt-small text-ui-fg-interactive hover:text-ui-fg-interactive-hover focus-visible:shadow-borders-focus rounded-sm outline-none"
          >
            {isOpen ? "Show less" : `and ${changes.length - LINES} more`}
          </button>
        )}
        {problems.map((problem) => (
          <div key={problem} className="mt-1 flex gap-2">
            <ExclamationCircle className="text-ui-tag-orange-icon mt-0.5 shrink-0" />
            <Text size="small" className="text-pretty">
              {problem}
            </Text>
          </div>
        ))}
      </div>
      <div className="flex shrink-0 justify-end gap-2">
        <Button
          size="small"
          variant="secondary"
          className={PRESS}
          disabled={isSaving}
          onClick={discard}
        >
          Discard
        </Button>
        <Button
          size="small"
          className={PRESS}
          disabled={problems.length > 0}
          isLoading={isSaving}
          onClick={save}
        >
          Save
        </Button>
      </div>
    </section>
  );
}

/** Asks before the Operator loses changes, inside the admin and when the tab closes. */
export function LeaveGuard({ hasChanges }: { hasChanges: boolean }): ReactNode {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasChanges && currentLocation.pathname !== nextLocation.pathname,
  );
  useBeforeUnload(
    useCallback(
      (event) => {
        if (hasChanges) {
          event.preventDefault();
        }
      },
      [hasChanges],
    ),
  );

  return (
    <Prompt open={blocker.state === "blocked"}>
      <Prompt.Content>
        <Prompt.Header>
          <Prompt.Title>Leave without saving?</Prompt.Title>
          <Prompt.Description>The changes on this page go away.</Prompt.Description>
        </Prompt.Header>
        <Prompt.Footer>
          <Prompt.Cancel onClick={() => blocker.reset?.()}>Stay</Prompt.Cancel>
          <Prompt.Action onClick={() => blocker.proceed?.()}>Leave</Prompt.Action>
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  );
}

import { Button, clx, Text } from "@medusajs/ui";
import { useId, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { daysFor, formatStep } from "../../lib/days";
import type { Story } from "../../lib/parcel-story";
import { PRESS } from "../catalog/motion";
import { Fold } from "../catalog/fold";
import "./days.css";

interface TimelineProps {
  readonly story: Story;
  readonly now: number;
  /** Who brings it, and the number. */
  readonly foot: ReactNode;
  readonly actions?: ReactNode;
}

const walk = ({ key, currentTarget }: KeyboardEvent<HTMLButtonElement>) => {
  const buttons = [...(currentTarget.parentElement?.querySelectorAll("button") ?? [])];
  const to = Number(key === "ArrowRight") - Number(key === "ArrowLeft");
  buttons[buttons.indexOf(currentTarget) + to]?.focus();
};

/**
 * The days of one Parcel. Each step is where it happened in time, and one line below says what it
 * was. The pointer reads the nearest step, and the arrow keys walk along them.
 */
export function Timeline({ story, now, foot, actions }: TimelineProps): ReactNode {
  const { steps, takenAt, isDelivered } = story;
  const listId = useId();
  const [read, setRead] = useState<number>();
  const [isOpen, setIsOpen] = useState(false);
  const lastIndex = steps.length - 1;
  const index = Math.min(read ?? lastIndex, lastIndex);
  const step = steps[index] ?? steps[0];
  const last = steps[lastIndex] ?? steps[0];
  const end = isDelivered ? last.at : now;
  const { days, percent, covers } = daysFor(steps[0].at, end, now, { min: 5, max: 14 });
  const today = days.findIndex(({ isToday }) => isToday);
  const left = (moment: number) => `${percent(moment)}%`;
  const across = (from: number, to: number) => ({
    left: left(from),
    width: `${percent(to) - percent(from)}%`,
  });

  const readNearest = ({ currentTarget, clientX }: PointerEvent<HTMLDivElement>) => {
    const { left: edge, width } = currentTarget.getBoundingClientRect();
    const at = ((clientX - edge) / width) * 100;
    const distances = steps.map((candidate) => Math.abs(percent(candidate.at) - at));
    setRead(distances.lastIndexOf(Math.min(...distances)));
  };

  return (
    <div className="tabular-nums">
      <div
        className="relative mx-6 h-[88px]"
        onPointerMove={readNearest}
        onPointerLeave={() => setRead(undefined)}
      >
        {days.map(({ at, name, isToday }, position) => (
          <div
            key={at}
            className="border-ui-border-base absolute bottom-[22px] top-0 border-l"
            style={{ left: left(at) }}
          >
            {/* Two weeks have no space for a name below each day. */}
            {(days.length <= 7 || (today - position) % 2 === 0) && (
              <span
                className={clx(
                  "txt-compact-xsmall absolute left-0 top-full whitespace-nowrap pt-1.5",
                  isToday ? "text-ui-fg-base font-medium" : "text-ui-fg-muted",
                )}
              >
                {isToday ? "Today" : name}
              </span>
            )}
          </div>
        ))}
        <div className="absolute inset-x-0 top-10">
          <div className="days-line" data-waits style={across(steps[0].at, takenAt ?? end)} />
          {takenAt !== undefined && <div className="days-line" style={across(takenAt, end)} />}
        </div>
        {!isDelivered && (
          <div
            className="bg-ui-fg-base absolute bottom-[22px] top-6 w-px"
            style={{ left: left(now) }}
          >
            <span className="txt-compact-xsmall bg-ui-bg-base text-ui-fg-base absolute -top-5 -translate-x-1/2 px-1 font-medium">
              Now
            </span>
          </div>
        )}
        <div className="absolute inset-x-0 top-[30px]">
          {steps.map(
            ({ at, title }, position) =>
              covers(at) && (
                <button
                  key={at}
                  type="button"
                  aria-label={`${formatStep(at, now)}, ${title}`}
                  data-read={position === index ? "" : undefined}
                  className="days-step"
                  style={{ left: left(at) }}
                  onFocus={() => setRead(position)}
                  onBlur={() => setRead(undefined)}
                  onKeyDown={walk}
                />
              ),
          )}
        </div>
      </div>
      {/* The list says it too, so one of the two is enough. */}
      <Fold isOpen={!isOpen} className="mt-2">
        <div className="mx-6 flex min-h-11 items-center gap-x-3 border-t py-3">
          <Text
            size="small"
            leading="compact"
            className="text-ui-fg-muted w-28 shrink-0 whitespace-nowrap"
          >
            {formatStep(step.at, now)}
          </Text>
          <Text size="small" leading="compact" weight="plus">
            {step.title}
          </Text>
        </div>
      </Fold>
      <Fold isOpen={isOpen}>
        <ol id={listId} className="mx-6 border-t py-3">
          {steps.toReversed().map(({ at, title }, position) => (
            <li key={at} className="group relative flex gap-x-3 pb-3 last:pb-0">
              <Text
                size="small"
                leading="compact"
                className="text-ui-fg-muted w-28 shrink-0 whitespace-nowrap"
              >
                {formatStep(at, now)}
              </Text>
              <span
                className={clx(
                  "border-ui-fg-base z-[1] mt-1 size-2.5 shrink-0 rounded-full border-2",
                  position === 0 ? "bg-ui-fg-base" : "bg-ui-bg-base",
                )}
              />
              <span className="bg-ui-border-strong absolute bottom-[-6px] left-[128px] top-3 w-px group-last:hidden" />
              <Text size="small" leading="compact" weight={position === 0 ? "plus" : "regular"}>
                {title}
              </Text>
            </li>
          ))}
        </ol>
      </Fold>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t px-6 py-3">
        <div className="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-2">{foot}</div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {steps.length > 1 && (
            <Button
              size="small"
              variant="transparent"
              className={PRESS}
              aria-expanded={isOpen}
              aria-controls={listId}
              onClick={() => setIsOpen(!isOpen)}
            >
              {isOpen ? "Hide the steps" : "All steps"}
            </Button>
          )}
          {actions}
        </div>
      </div>
    </div>
  );
}

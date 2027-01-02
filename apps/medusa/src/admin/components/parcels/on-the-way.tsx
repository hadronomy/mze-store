import { TriangleRightMini } from "@medusajs/icons";
import { clx, Container, Heading, Text } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";
import type { ParcelToSend } from "../../../parcels/types";
import { daysFor, formatShortSpan } from "../../lib/days";
import type { Days } from "../../lib/days";
import { plural } from "../../lib/format";
import { Fold } from "../catalog/fold";
import { TURN } from "../catalog/motion";
import { ParcelCard } from "./parcel-card";
import "./days.css";

const DAY_MS = 24 * 60 * 60 * 1000;

/** After a week, the Carrier probably delivered it and nobody wrote that down, or it is lost. */
const LONG_MS = 7 * DAY_MS;

const GRID = "grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[11rem_minmax(0,1fr)_6rem] gap-x-6";

interface RowProps {
  readonly parcel: ParcelToSend;
  readonly takenAt: number;
  readonly now: number;
  readonly week: Days;
}

function Row({ parcel, takenAt, now, week }: RowProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const { percent, days, covers } = week;
  const isLong = now - takenAt > LONG_MS;

  return (
    <li className="border-t">
      <button
        type="button"
        aria-expanded={isOpen}
        className={clx(
          GRID,
          "hover:bg-ui-bg-base-hover focus-visible:shadow-borders-focus w-full items-center px-6 text-left outline-none",
        )}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className="min-w-0 py-3">
          <Text as="span" size="small" leading="compact" weight="plus" className="block truncate">
            {parcel.receiver.name}
          </Text>
          <Text
            as="span"
            size="small"
            leading="compact"
            className="text-ui-fg-subtle mt-1 block truncate"
          >
            {parcel.receiver.city}
          </Text>
        </span>
        <span
          aria-hidden
          className="relative h-full min-h-6 max-md:order-last max-md:col-span-2 max-md:mb-3"
        >
          {days.map(({ at }) => (
            <span
              key={at}
              className="border-ui-border-base absolute inset-y-0 border-l"
              style={{ left: `${percent(at)}%` }}
            />
          ))}
          <span
            className="days-line top-1/2 -translate-y-1/2"
            style={{
              left: `${percent(takenAt)}%`,
              width: `${percent(now) - percent(takenAt)}%`,
            }}
          />
          {covers(takenAt) && (
            <span
              className="bg-ui-fg-base border-ui-bg-base absolute top-1/2 size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
              style={{ left: `${percent(takenAt)}%` }}
            />
          )}
          <span
            className="bg-ui-border-strong absolute inset-y-0 w-px"
            style={{ left: `${percent(now)}%` }}
          />
        </span>
        <span className="flex items-center justify-end gap-x-2 tabular-nums">
          <Text
            as="span"
            size="small"
            leading="compact"
            weight={isLong ? "plus" : "regular"}
            className={clx(
              "whitespace-nowrap",
              isLong ? "text-ui-tag-orange-text" : "text-ui-fg-subtle",
            )}
          >
            {formatShortSpan(now - takenAt)}
          </Text>
          <TriangleRightMini
            className={clx("shrink-0", "text-ui-fg-muted", TURN, isOpen && "rotate-90")}
          />
        </span>
      </button>
      <Fold isOpen={isOpen}>
        <div className="border-t">
          <ParcelCard parcel={parcel} now={now} />
        </div>
      </Fold>
    </li>
  );
}

interface OnTheWayProps {
  readonly parcels: ReadonlyArray<ParcelToSend>;
  readonly now: number;
}

/** All the Parcels that a Carrier has, on the same days. The one that left first is on top. */
export function OnTheWay({ parcels, now }: OnTheWayProps): ReactNode {
  const moving = parcels
    .flatMap((parcel) =>
      parcel.taken_at ? [{ parcel, takenAt: Date.parse(parcel.taken_at) }] : [],
    )
    .toSorted((one, other) => one.takenAt - other.takenAt);
  const late = moving.filter(({ takenAt }) => now - takenAt > LONG_MS).length;
  const first = moving[0]?.takenAt;
  const week = daysFor(first ?? now, now, now, { min: 5, max: 10 });

  return (
    <Container className="overflow-hidden p-0">
      <div className="px-6 py-4">
        <Heading level="h2">On the way</Heading>
        <Text size="small" className="text-ui-fg-subtle text-pretty">
          {moving.length === 0
            ? "No Carrier has a Parcel of the shop now."
            : plural(moving.length, "Parcel")}
          {late > 0 &&
            `. ${late === 1 ? "One" : late} left more than a week ago, so look on the page of the Carrier.`}
        </Text>
      </div>
      {moving.length > 0 && (
        <>
          <div aria-hidden className={clx(GRID, "border-t px-6 max-md:hidden")}>
            <span />
            <span className="relative h-8">
              {week.days.map(({ at, name, isToday }) => (
                <span
                  key={at}
                  className={clx(
                    "txt-compact-xsmall absolute top-2 whitespace-nowrap tabular-nums",
                    isToday ? "text-ui-fg-base font-medium" : "text-ui-fg-muted",
                  )}
                  style={{ left: `${week.percent(at)}%` }}
                >
                  {isToday ? "Today" : name}
                </span>
              ))}
            </span>
          </div>
          <ul>
            {moving.map(({ parcel, takenAt }) => (
              <Row key={parcel.id} parcel={parcel} takenAt={takenAt} now={now} week={week} />
            ))}
          </ul>
        </>
      )}
    </Container>
  );
}

import { plural } from "./format";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** A few days in a row, and where a moment is between them. */
export interface Days {
  readonly days: ReadonlyArray<{
    readonly at: number;
    readonly name: string;
    readonly isToday: boolean;
  }>;
  /** From 0 to 100. A moment outside stays at the edge. */
  readonly percent: (moment: number) => number;
  /** A moment before the first day has no place of its own, so it gets no dot. */
  readonly covers: (moment: number) => boolean;
}

const weekday = new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric" });
/** “Wed 6”, in the order that people say it. */
const nameOf = (day: Date) => {
  const parts = weekday.formatToParts(day);
  const part = (type: "weekday" | "day") =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";

  return `${part("weekday")} ${part("day")}`;
};

const startOf = (moment: number, offset = 0): Date => {
  const day = new Date(moment);
  day.setHours(0, 0, 0, 0);
  // A day of 23 or 25 hours stays one day.
  day.setDate(day.getDate() + offset);

  return day;
};

const between = (from: number, to: number) =>
  Math.round((startOf(to).getTime() - startOf(from).getTime()) / DAY_MS);

/**
 * The days from the first moment to the last one, and the day after it. Never fewer than `min`, so
 * one day does not fill the page, and never more than `max`: the oldest ones go.
 */
export function daysFor(
  first: number,
  last: number,
  now: number,
  { min, max }: { readonly min: number; readonly max: number },
): Days {
  const length = Math.min(Math.max(between(first, last) + 2, min), max);
  const from = Math.max(startOf(first).getTime(), startOf(last, 2 - length).getTime());
  const end = startOf(from, length).getTime();
  const today = startOf(now).getTime();

  return {
    days: Array.from({ length }, (_, index) => {
      const day = startOf(from, index);

      return { at: day.getTime(), name: nameOf(day), isToday: day.getTime() === today };
    }),
    percent: (moment) => (Math.min(Math.max(moment, from), end) - from) / ((end - from) / 100),
    covers: (moment) => moment >= from && moment <= end,
  };
}

const stepDay = new Intl.DateTimeFormat("en", { weekday: "short" });
const stepTime = new Intl.DateTimeFormat([], { timeStyle: "short" });
const stepDate = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });
/** “Wed 17:20” in the last days, and “Mar 12, 17:20” before them. */
export const formatStep = (moment: number, now: number): string =>
  now - moment < 6 * DAY_MS
    ? `${stepDay.format(moment)} ${stepTime.format(moment)}`
    : `${stepDate.format(moment)}, ${stepTime.format(moment)}`;

/** “3 hours”, “2 days and 18 hours”, “9 days”. Hours say nothing after a few days. */
export function formatSpan(ms: number): string {
  const { days, hours } = spanOf(ms);

  return days === 0 || days > 3 || hours === 0
    ? formatShortSpan(ms)
    : `${plural(days, "day")} and ${plural(hours, "hour")}`;
}

/** “3 hours”, “2 days”. For a list, where the line beside it says the rest. */
export function formatShortSpan(ms: number): string {
  const { days, hours } = spanOf(ms);

  return days === 0 ? plural(hours, "hour") : plural(days, "day");
}

/** What is shorter than an hour counts as one. */
const spanOf = (ms: number) => {
  const hours = Math.max(Math.round(ms / HOUR_MS), 1);

  return { days: Math.floor(hours / 24), hours: hours % 24 };
};

const longDay = new Intl.DateTimeFormat("en", { weekday: "long" });
/** “today at 13:04”, “yesterday at 13:04”, “on Wednesday at 13:04”, “on Mar 12”. */
export function formatWhen(iso: string, now: number): string {
  const moment = Date.parse(iso);
  const days = daysAgo(iso, now);
  const time = stepTime.format(moment);
  if (days < 2) {
    return `${days === 0 ? "today" : "yesterday"} at ${time}`;
  }

  return days < 7 ? `on ${longDay.format(moment)} at ${time}` : `on ${stepDate.format(moment)}`;
}

/** Whole days that passed, for a list. */
export const daysAgo = (iso: string, now: number): number => between(Date.parse(iso), now);

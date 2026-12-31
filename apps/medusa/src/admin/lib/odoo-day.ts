import type { OdooResponse } from "../../api/admin/odoo/types";
import { formatTime, plural } from "./format";

type Day = OdooResponse["day"];

/** How one check ended. “unknown” is a time when Medusa itself was away. */
type Outcome = Day["stretches"][number]["state"] | "unknown";

/** One line of the graph: a check, or a few of them on a phone. */
export interface Check {
  readonly at: Date;
  readonly outcome: Outcome;
  readonly products: number;
}

/** The worst one speaks for a group, so a short problem does not disappear on a phone. */
const WORST: ReadonlyArray<Outcome> = ["stuck", "silent", "answered", "off", "unknown"];

/** Every check of the day, the oldest first, with `size` of them in each line. */
export function checksOf(day: Day, size: number): ReadonlyArray<Check> {
  const step = day.check_every_ms;
  const until = Date.parse(day.until);
  // The next one after `from`: a check of exactly 24 hours ago has the same time on the clock as the latest.
  const first = (Math.floor(Date.parse(day.from) / (step * size)) + 1) * step * size;
  const checks = Array.from({ length: Math.floor((until - first) / step) + 1 }, (_, index) =>
    checkAt(day, first + index * step),
  );

  return Array.from({ length: Math.ceil(checks.length / size) }, (_, index) => {
    const group = checks.slice(index * size, (index + 1) * size);
    return {
      at: new Date(first + index * step * size),
      outcome:
        WORST.find((outcome) => group.some((check) => check.outcome === outcome)) ?? "unknown",
      products: group.reduce((sum, { products }) => sum + products, 0),
    };
  });
}

function checkAt({ stretches, changes, check_every_ms: step }: Day, start: number) {
  const isInside = (iso: string) => {
    const moment = Date.parse(iso);
    return moment >= start && moment < start + step;
  };
  const outcome: Outcome =
    // Two stretches can share the time between two checks. The later one had the later check.
    stretches.findLast(
      ({ from, until }) => Date.parse(from) < start + step && Date.parse(until) >= start,
    )?.state ?? "unknown";

  return {
    outcome,
    products: changes
      .filter(({ at }) => isInside(at))
      .reduce((sum, { product_count: count }) => sum + count, 0),
  };
}

/** The shop did not hear from Odoo, or could not use what it said. */
export const isFailed = ({ outcome }: Pick<Check, "outcome">): boolean =>
  outcome === "silent" || outcome === "stuck";

const SAYS = {
  answered: "Nothing new",
  silent: "Odoo did not answer",
  stuck: "The shop could not follow Odoo",
  off: "Automatic was off",
  unknown: "Medusa did not check",
} satisfies Record<Outcome, string>;

export function describeCheck(check: Check) {
  const { at, outcome, products } = check;
  const changed = products > 0 ? [`${plural(products, "Product")} changed`] : [];

  return {
    time: formatTime(at),
    text: [...changed, ...(isFailed(check) || products === 0 ? [SAYS[outcome]] : [])].join(". "),
  };
}

/** The whole day in one line. */
export function summaryOf(day: Day): string {
  const checks = checksOf(day, 1);
  const products = checks.reduce((sum, check) => sum + check.products, 0);
  const minutes = (checks.filter(isFailed).length * day.check_every_ms) / 60_000;

  return [
    products === 0
      ? "Nothing changed in the last 24 hours"
      : `${plural(products, "Product")} changed in the last 24 hours`,
    ...(minutes === 0 ? [] : [`${durationOf(minutes)} without Odoo`]),
  ].join(", ");
}

const durationOf = (minutes: number) =>
  minutes < 120 ? plural(minutes, "minute") : plural(Math.round(minutes / 60), "hour");

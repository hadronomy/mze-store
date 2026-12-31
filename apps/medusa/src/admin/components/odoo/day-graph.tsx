import { Text } from "@medusajs/ui";
import { barY, crosshair, defineChart } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { OdooResponse } from "../../../api/admin/odoo/types";
import { formatHour } from "../../lib/format";
import { checksOf, describeCheck, isFailed, summaryOf } from "../../lib/odoo-day";
import type { Check } from "../../lib/odoo-day";

/** Below this width, 288 lines have no space between them. */
const PHONE = 560;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Up is good and down is bad, so the colours are not alone in saying it. A failure hides a change
 * at the same time, because an Operator must see it first.
 */
const heightOf = (check: Check): number => {
  const { outcome, products } = check;
  if (isFailed(check)) {
    return -16;
  }
  if (products > 0) {
    // One Product must be easy to see, and a hundred must not hide it.
    return Math.min(10 + Math.sqrt(products) * 7, 40);
  }

  return outcome === "answered" ? 6 : 0;
};

const paintOf = (check: Check): string => {
  if (isFailed(check)) {
    return "var(--tag-red-icon)";
  }

  return check.products > 0
    ? "var(--fg-base)"
    : "color-mix(in srgb, var(--tag-green-icon) 60%, transparent)";
};

/** Half of a label such as “12 AM”, in pixels. */
const HALF_LABEL = 12;

/** Every three hours, or six on a phone. No label leaves the graph, and none touches “Now”. */
function ticksOf(checks: ReadonlyArray<Check>, width: number) {
  const every = width < PHONE ? 6 : 3;
  const margin = Math.ceil((HALF_LABEL * checks.length) / width);
  const now = checks.at(-1 - margin)?.at;
  const isFree = (at: Date) =>
    now !== undefined && now.getTime() - at.getTime() > (every / 2.5) * HOUR_MS;

  return {
    hours: checks
      .slice(margin)
      .flatMap(({ at }) =>
        at.getMinutes() === 0 && at.getHours() % every === 0 && isFree(at) ? at : [],
      ),
    now,
  };
}

const chartOf = (day: OdooResponse["day"]) =>
  defineChart(({ width }) => {
    const checks = checksOf(day, width < PHONE ? 3 : 1);
    const { hours, now } = ticksOf(checks, width);

    return {
      marks: [
        crosshair({
          x: { band: { inset: -2, radius: 3, fill: "var(--fg-base)", fillOpacity: 0.12 } },
          y: false,
        }),
        barY(checks, { x: "at", y1: 0, y2: heightOf, fill: paintOf, radius: 1 }),
      ],
      scales: {
        x: {
          scale: () => scaleBand<Date>().padding(0.5),
          axis: {
            line: false,
            ticks: {
              values: now ? [...hours, now] : hours,
              format: (at: Date) => (at === now ? "Now" : formatHour(at)),
              size: 0,
            },
          },
        },
        y: { scale: scaleLinear, domain: [-18, 40], axis: false },
      },
      theme: { muted: "var(--fg-muted)" },
      margin: { left: 0, right: 0, top: 0 },
      focus: "nearest-x",
      focusRing: false,
      maxFocusDistance: Number.POSITIVE_INFINITY,
    };
  });

/** The last 24 hours, one line for each check. The text below says what happened at the line under the pointer. */
export function DayGraph({ day }: { day: OdooResponse["day"] }): ReactNode {
  const [check, setCheck] = useState<Check | null>(null);
  const chart = useMemo(() => chartOf(day), [day]);
  const summary = summaryOf(day);
  const pointed = check && describeCheck(check);

  return (
    <div className="min-w-0 [&_svg]:rounded-sm [&_svg:focus-visible]:outline-2 [&_svg:focus-visible]:outline-offset-4 [&_svg:focus-visible]:outline-[var(--border-interactive)]">
      <Chart
        definition={chart}
        height={92}
        ariaLabel={summary}
        onFocusChange={(point) => setCheck(point?.datum ?? null)}
      />
      <Text
        size="small"
        className="text-ui-fg-subtle text-pretty mt-3 tabular-nums"
        aria-live="polite"
      >
        {pointed ? (
          <>
            <span className="text-ui-fg-base txt-compact-small-plus">{pointed.time}</span>{" "}
            {pointed.text}
          </>
        ) : (
          summary
        )}
      </Text>
    </div>
  );
}

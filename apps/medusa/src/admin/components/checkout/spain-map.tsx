import { Text, clx } from "@medusajs/ui";
import type { ProvinceCode } from "@mze-store/territory/spain";
import { useState } from "react";
import type { ReactNode } from "react";
import { provinceName } from "../../../checkout/settings";
import type { Zone } from "../../../checkout/settings";
import { zoneColor } from "./zone-color";
import { INSET, OUTLINES } from "./spain-outlines";

/** Too small to point at, so an unseen edge around them counts too. */
const SMALL: ReadonlySet<ProvinceCode> = new Set(["es-gc", "es-tf", "es-pm"]);
/** Smaller than a pixel here. */
const DOTS: ReadonlySet<ProvinceCode> = new Set(["es-ce", "es-ml"]);

interface SpainMapProps {
  readonly zones: ReadonlyArray<Zone>;
  readonly onPick: (code: ProvinceCode) => void;
  /** Has a line around it. */
  readonly selected?: ProvinceCode;
  /** The other zones step back. */
  readonly focus?: number;
}

/**
 * Spain with each Province in the colour of its zone.
 *
 * Only a pointer can use it. Each place that shows it has a field or a list for
 * the same choice, so screen readers and the keyboard do not walk through 52 shapes.
 */
export function SpainMap({ zones, onPick, selected, focus }: SpainMapProps): ReactNode {
  const [pointed, setPointed] = useState<ProvinceCode>();
  const zoneOf = (code: ProvinceCode) =>
    zones.findIndex(({ provinces: codes }) => codes.includes(code));
  // With a focus its zone stands out, and without one the chosen Province does.
  const isQuiet = (code: ProvinceCode, zone: number) =>
    focus === undefined ? code !== selected : zone !== focus;
  const outline = OUTLINES.find(({ code }) => code === selected);

  return (
    <div className="relative" aria-hidden>
      <Text
        size="small"
        leading="compact"
        className="text-ui-fg-subtle pointer-events-none absolute left-0 top-0"
      >
        {pointed && (
          <>
            <span className="text-ui-fg-base font-medium">{provinceName(pointed)}</span>
            <br />
            {zones[zoneOf(pointed)]?.name ?? "No delivery"}
          </>
        )}
      </Text>
      <svg
        viewBox="-4 6 570 416"
        className="block w-full overflow-visible"
        onPointerLeave={() => setPointed(undefined)}
      >
        <path d={INSET} className="stroke-ui-border-strong fill-none" />
        {OUTLINES.map(({ code, x, y, path }) => {
          const zone = zoneOf(code);

          return (
            <g
              key={code}
              className={clx(
                "cursor-pointer stroke-ui-bg-base [stroke-linejoin:round]",
                zoneColor(zone).text,
                isQuiet(code, zone) ? "opacity-50" : "opacity-100",
                "[@media(hover:hover)]:hover:opacity-75",
              )}
              onPointerEnter={() => setPointed(code)}
              onClick={() => onPick(code)}
            >
              {SMALL.has(code) && (
                <path d={path} className="fill-none stroke-transparent" strokeWidth={14} />
              )}
              {DOTS.has(code) ? (
                <>
                  <circle cx={x} cy={y} r={14} className="fill-transparent stroke-none" />
                  <circle cx={x} cy={y} r={6} className="fill-current" />
                </>
              ) : (
                <path d={path} className="fill-current" />
              )}
            </g>
          );
        })}
        {outline && (
          <g className="stroke-ui-fg-base pointer-events-none fill-none [stroke-linejoin:round] [stroke-width:2]">
            {DOTS.has(outline.code) ? (
              <circle cx={outline.x} cy={outline.y} r={8} />
            ) : (
              <path d={outline.path} />
            )}
          </g>
        )}
      </svg>
    </div>
  );
}

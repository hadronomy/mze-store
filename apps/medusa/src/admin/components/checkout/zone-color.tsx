import { clx } from "@medusajs/ui";
import type { ReactNode } from "react";

const COLORS = [
  { text: "text-ui-tag-green-icon", background: "bg-ui-tag-green-icon" },
  { text: "text-ui-tag-blue-icon", background: "bg-ui-tag-blue-icon" },
  { text: "text-ui-tag-orange-icon", background: "bg-ui-tag-orange-icon" },
  { text: "text-ui-tag-purple-icon", background: "bg-ui-tag-purple-icon" },
  { text: "text-ui-tag-red-icon", background: "bg-ui-tag-red-icon" },
] as const;

const NO_ZONE = { text: "text-ui-fg-disabled", background: "bg-ui-fg-disabled" } as const;

/** The colour of a zone, by its place in the list. The map and the table agree on it. */
export const zoneColor = (index: number): { readonly text: string; readonly background: string } =>
  index < 0 ? NO_ZONE : (COLORS[index % COLORS.length] ?? NO_ZONE);

/** Ties a row of the table to its part of the map. */
export const ZoneKey = ({ index }: { index: number }): ReactNode => (
  <span
    aria-hidden
    className={clx("block size-2.5 shrink-0 rounded-[3px]", zoneColor(index).background)}
  />
);

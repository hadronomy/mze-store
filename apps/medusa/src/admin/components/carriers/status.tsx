import { clx, Text } from "@medusajs/ui";
import type { ReactNode } from "react";

const TONE = {
  good: "bg-ui-tag-green-icon",
  bad: "bg-ui-tag-orange-icon",
  quiet: "bg-ui-tag-neutral-icon",
} as const;

interface StatusProps {
  readonly tone: keyof typeof TONE;
  readonly children: ReactNode;
}

/** How it is with a Carrier, in one sentence. */
export const Status = ({ tone, children }: StatusProps): ReactNode => (
  <span className="flex min-w-0 gap-x-2.5">
    <span aria-hidden className={clx("mt-1.5 size-2 shrink-0 rounded-[2px]", TONE[tone])} />
    <Text as="span" size="small" className="text-ui-fg-subtle min-w-0 text-pretty tabular-nums">
      {children}
    </Text>
  </span>
);

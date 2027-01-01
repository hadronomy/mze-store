import { DatePicker } from "@medusajs/ui";
import type { ReactNode } from "react";

/** A key lives for a year at most, so that a forgotten one ends by itself. */
const LONGEST = 365 * 86_400_000;
const range = () => ({ first: new Date(), last: new Date(Date.now() + LONGEST) });

/** The day when a key stops to work. It takes only a day that the server takes too. */
export function LastDay({
  label,
  value,
  isDisabled = false,
  onChange,
}: {
  label: string;
  value: Date | null;
  isDisabled?: boolean;
  onChange: (day: Date) => void;
}): ReactNode {
  const { first, last } = range();

  return (
    <DatePicker
      size="small"
      aria-label={label}
      minValue={first}
      maxValue={last}
      value={value}
      isDisabled={isDisabled}
      onChange={(day) => {
        if (day && day > first && day <= last) {
          onChange(day);
        }
      }}
    />
  );
}

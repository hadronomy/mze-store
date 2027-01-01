import { clx, Tooltip } from "@medusajs/ui";
import { useId } from "react";
import type { ReactNode } from "react";

export interface Segment<Value extends string> {
  readonly value: Value;
  readonly label: string;
  readonly icon?: ReactNode;
  /** Why nobody can select it now. */
  readonly refusal?: string | undefined;
}

interface SegmentsProps<Value extends string> {
  readonly label: string;
  readonly value: Value;
  readonly segments: ReadonlyArray<Segment<Value>>;
  readonly isDisabled?: boolean;
  readonly onChange: (value: Value) => void;
}

/** One of a few, all in view. These are real radio buttons, so the arrow keys work. */
export function Segments<Value extends string>({
  label,
  value,
  segments,
  isDisabled = false,
  onChange,
}: SegmentsProps<Value>): ReactNode {
  const name = useId();

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="bg-ui-bg-subtle shadow-borders-base dark:bg-ui-bg-base inline-flex max-w-full rounded-lg p-0.5"
    >
      {segments.map(({ value: own, label: text, icon, refusal }) => {
        const segment = (
          <label
            key={own}
            className={clx(
              "txt-compact-small-plus text-ui-fg-subtle relative flex items-center gap-x-1.5 whitespace-nowrap rounded-md px-2.5 py-1 transition-[background-color,color,box-shadow] duration-150 ease-out",
              "has-[:checked]:bg-ui-bg-base has-[:checked]:text-ui-fg-base has-[:checked]:shadow-elevation-card-rest dark:has-[:checked]:bg-ui-bg-component-hover",
              "has-[:focus-visible]:shadow-borders-focus",
              refusal === undefined && !isDisabled
                ? "hover:text-ui-fg-base cursor-pointer"
                : "has-[:not(:checked)]:text-ui-fg-disabled cursor-not-allowed",
            )}
          >
            <input
              type="radio"
              name={name}
              value={own}
              checked={own === value}
              disabled={isDisabled || refusal !== undefined}
              onChange={() => onChange(own)}
              className="sr-only"
            />
            {icon}
            {text}
          </label>
        );

        return refusal === undefined ? (
          segment
        ) : (
          <Tooltip key={own} content={refusal}>
            {segment}
          </Tooltip>
        );
      })}
    </div>
  );
}

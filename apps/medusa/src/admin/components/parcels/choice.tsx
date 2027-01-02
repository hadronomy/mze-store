import { clx } from "@medusajs/ui";
import type { ReactNode } from "react";

interface ChoiceProps {
  /** The group that it belongs to. */
  readonly name: string;
  readonly label?: string;
  readonly isChosen: boolean;
  readonly onChoose: () => void;
  readonly className?: string;
  readonly children: ReactNode;
}

/** One of a few things that exclude each other, where the thing itself is the button. */
export const Choice = ({
  name,
  label,
  isChosen,
  onChoose,
  className,
  children,
}: ChoiceProps): ReactNode => (
  <label
    className={clx(
      "shadow-borders-base flex cursor-pointer rounded-md transition-shadow duration-150",
      "has-[:checked]:shadow-borders-interactive-with-active has-[:focus-visible]:shadow-borders-focus",
      className,
    )}
  >
    <input
      type="radio"
      name={name}
      aria-label={label}
      checked={isChosen}
      onChange={onChoose}
      className="sr-only"
    />
    {children}
  </label>
);

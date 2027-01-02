import type { ReactNode } from "react";

interface QuietButtonProps {
  readonly onPress: () => void;
  readonly label?: string;
  readonly children: ReactNode;
}

/** The smaller way out, beside the button that an Operator presses all day. */
export const QuietButton = ({ onPress, label, children }: QuietButtonProps): ReactNode => (
  <button
    type="button"
    aria-label={label}
    className="txt-compact-small-plus text-ui-fg-subtle hover:text-ui-fg-base focus-visible:shadow-borders-focus disabled:text-ui-fg-disabled shrink-0 rounded outline-none"
    onClick={onPress}
  >
    {children}
  </button>
);

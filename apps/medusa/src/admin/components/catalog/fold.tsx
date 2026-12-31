import { clx } from "@medusajs/ui";
import type { ReactNode } from "react";
import { FOLD } from "./motion";

interface FoldProps {
  readonly isOpen: boolean;
  /** For the keyboard, where motion only makes the page feel slow. */
  readonly isInstant?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}

/** Opens and closes by its height. Closed content is out of reach for the keyboard and for screen readers. */
export const Fold = ({ isOpen, isInstant = false, className, children }: FoldProps): ReactNode => (
  <div
    inert={!isOpen}
    className={clx(
      "grid",
      !isInstant && FOLD,
      isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0",
      className,
    )}
  >
    <div className="min-h-0 overflow-hidden">{children}</div>
  </div>
);

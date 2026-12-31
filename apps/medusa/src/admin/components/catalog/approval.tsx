import { Text, clx } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";
import { subjectOf } from "../../lib/catalog";
import type { Approval as Approved, CatalogImports } from "../../lib/catalog";
import { PRESS, SWAP, SWAPPED_OUT } from "./motion";

interface ApprovalProps {
  readonly approval: Approved;
  readonly name: string;
  readonly imports: CatalogImports;
  readonly isApproved?: boolean;
}

/** Agrees with one thing that waits. The button turns into “Approved” in its own place, so the Operator sees that it worked. */
export function Approval({
  approval,
  name,
  imports,
  isApproved = false,
}: ApprovalProps): ReactNode {
  // An approval from before has no button to turn from, until Undo makes the price wait again.
  const [hasButton, setHasButton] = useState(!isApproved);
  if (!isApproved && !hasButton) {
    setHasButton(true);
  }

  return (
    <span className="grid justify-items-end *:col-start-1 *:row-start-1">
      {hasButton && (
        <button
          type="button"
          aria-label={`Approve ${name}`}
          inert={isApproved}
          disabled={imports.isBusy}
          onClick={() => imports.approve([approval])}
          className={clx("block rounded-sm outline-hidden", PRESS, "group/approve")}
        >
          <span
            className={clx(
              "txt-compact-small-plus text-ui-fg-interactive group-hover/approve:group-enabled/approve:after:bg-ui-bg-interactive/10 group-focus-visible/approve:after:shadow-borders-focus group-disabled/approve:text-ui-fg-disabled relative block whitespace-nowrap after:absolute after:-inset-x-2 after:-inset-y-1.5 after:rounded-md",
              SWAP,
              isApproved && SWAPPED_OUT,
            )}
          >
            {isApproved || imports.isApproving(subjectOf(approval)) ? "Approving…" : "Approve"}
          </span>
        </button>
      )}
      <Done isShown={isApproved}>Approved</Done>
    </span>
  );
}

/** What a finished row says before it goes. */
export const Done = ({ isShown, children }: { isShown: boolean; children: string }): ReactNode => (
  <Text
    as="span"
    size="small"
    leading="compact"
    aria-hidden={!isShown}
    className={clx("text-ui-fg-subtle pointer-events-none", SWAP, !isShown && SWAPPED_OUT)}
  >
    {children}
  </Text>
);

import { Text } from "@medusajs/ui";
import type { ReactNode } from "react";

interface LineProps {
  readonly name: string;
  readonly detail: string;
  readonly icon?: ReactNode;
  readonly action?: ReactNode;
}

/** One thing of an Account: what it is, something about it, and what an Operator can do. */
export const Line = ({ name, detail, icon, action }: LineProps): ReactNode => (
  <div className="flex items-center gap-3">
    {icon && (
      <span aria-hidden className="text-ui-fg-subtle flex w-5 shrink-0 justify-center">
        {icon}
      </span>
    )}
    <div className="min-w-0 flex-1">
      <Text size="small" leading="compact" weight="plus" className="truncate" title={name}>
        {name}
      </Text>
      <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1 text-pretty">
        {detail}
      </Text>
    </div>
    {action}
  </div>
);

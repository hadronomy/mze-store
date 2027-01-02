import { Text } from "@medusajs/ui";
import type { ReactNode } from "react";

/** Lines of one kind, under their name. */
export const Group = ({ title, children }: { title: string; children: ReactNode }): ReactNode => (
  <div className="flex flex-col gap-4 px-6 py-4">
    <Text size="small" leading="compact" weight="plus" className="text-ui-fg-muted">
      {title}
    </Text>
    {children}
  </div>
);

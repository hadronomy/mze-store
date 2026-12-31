import { Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import { formatPercent } from "../../lib/format";

/** From this part on, a price change waits for an Operator. Keep it equal to BIG_CHANGE in packages/catalog. */
const BIG_CHANGE = 0.3;

/** How much a price changed. Empty when there is nothing to compare. */
export function PriceChange({
  before,
  after,
}: {
  before: number | null;
  after: number | null;
}): ReactNode {
  if (!before || after === null) {
    return null;
  }
  const part = (after - before) / before;

  return (
    <Text
      as="span"
      size="small"
      leading="compact"
      className={
        Math.abs(part) >= BIG_CHANGE
          ? "text-ui-tag-orange-text tabular-nums"
          : "text-ui-fg-subtle tabular-nums"
      }
    >
      {formatPercent(part)}
    </Text>
  );
}

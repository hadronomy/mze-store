import { Text, clx } from "@medusajs/ui";
import type { ReactNode } from "react";
import { PriceChange } from "./price-change";
import { Thumbnail } from "./thumbnail";

/**
 * The columns of every block on the Catalog page, so a price stands under a
 * price from the first block to the last:
 * lane, picture, Product, Variant, kind, before, after, percent, action.
 */
export const COLUMNS =
  "grid grid-cols-[1.25rem_2rem_minmax(0,1fr)_auto] items-center gap-x-3 px-6 md:grid-cols-[1.25rem_2rem_minmax(0,1.15fr)_minmax(0,0.9fr)_6.5rem_5.5rem_5.5rem_3.5rem_5.5rem]";

/** From the Variant to the right edge, for a sentence instead of numbers. */
export const REST = "col-start-3 -col-end-1 md:col-start-4";

/** The head of a block: its lane and its title start where those of the rows do. */
export const HEAD = "flex min-h-14 items-center gap-3 px-6 py-3";
export const LANE = "text-ui-fg-muted grid size-5 shrink-0 place-items-center";

interface RowProps {
  readonly lane?: ReactNode;
  /** Absent when the row above is about the same Product. */
  readonly product?: { readonly title: ReactNode; readonly thumbnail: string | null };
  readonly variant?: ReactNode;
  readonly kind: string;
  readonly before?: string | undefined;
  readonly after?: string | undefined;
  /** `after` is not the price of the shop yet. */
  readonly isWaiting?: boolean;
  /** Both prices as numbers, to tell how much changed. */
  readonly change?: { readonly before: number | null; readonly after: number | null };
  readonly action?: ReactNode;
}

/** One Product, or one Variant of it. A phone has no room for each column, so the smaller facts go below the name. */
export const Row = ({
  lane,
  product,
  variant,
  kind,
  before,
  after,
  isWaiting = false,
  change,
  action,
}: RowProps): ReactNode => (
  <div
    className={clx(
      COLUMNS,
      "hover:bg-ui-bg-base-hover max-md:py-2",
      product ? "min-h-12" : "min-h-9",
    )}
  >
    <span className={LANE}>{lane}</span>
    <span className="flex">{product && <Thumbnail src={product.thumbnail} />}</span>
    <div className="min-w-0">
      {product && (
        <Text size="small" leading="compact" weight="plus" className="md:truncate">
          {product.title}
        </Text>
      )}
      <Text size="small" leading="compact" className="text-ui-fg-subtle tabular-nums md:hidden">
        {variant} {variant ? <>· {kind}</> : kind}
        {before && ` · was ${before}`}
      </Text>
    </div>
    <Text size="small" leading="compact" className="truncate max-md:hidden">
      {variant}
    </Text>
    <Text size="small" leading="compact" className="text-ui-fg-subtle truncate max-md:hidden">
      {kind}
    </Text>
    <Figure className="text-ui-fg-subtle max-md:hidden">{before}</Figure>
    <div className="flex min-w-0 flex-col items-end gap-y-1 md:contents">
      <Figure className={clx(isWaiting && "text-ui-fg-subtle")}>{after}</Figure>
      <span className="flex justify-end max-md:hidden">
        {change && <PriceChange {...change} />}
      </span>
      <span className="flex justify-end empty:max-md:hidden">{action}</span>
    </div>
  </div>
);

const Figure = ({
  children,
  className,
}: {
  children: string | undefined;
  className?: string;
}): ReactNode => (
  <Text
    size="small"
    leading="compact"
    title={children}
    className={clx("truncate text-right tabular-nums", className)}
  >
    {children}
  </Text>
);

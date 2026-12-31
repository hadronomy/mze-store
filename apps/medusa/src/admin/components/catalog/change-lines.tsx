import { Text, clx } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { LogLine, LogProduct } from "../../../api/admin/catalog/types";
import type { CatalogImports } from "../../lib/catalog";
import { plural } from "../../lib/format";
import type { Money } from "../../lib/format";
import { PriceChange } from "./price-change";

type Value = LogLine["after"];

export interface ChangeLinesProps {
  readonly product: LogProduct;
  readonly money: Money;
  /** Absent in a preview, where nothing waits yet. */
  readonly imports?: CatalogImports;
}

export const KIND = {
  draft: "New draft",
  "left the shop": "Left the shop",
  "came back": "Came back",
  "new Variant": "New Variant",
  "removed Variant": "Removed",
  options: "Options",
  SKU: "SKU",
  barcode: "Barcode",
  price: "Price",
  "proposal withdrawn": "Price stays",
} satisfies Record<LogLine["kind"], string>;

/** What changed in one Product. Each part of a line has its own column, so prices stand under prices. */
export const ChangeLines = ({ product, ...rest }: ChangeLinesProps): ReactNode => (
  <ul>
    {product.lines.map((line) => (
      <ChangeLine
        key={`${line.kind} ${line.variant?.id} ${line.waits}`}
        line={line}
        product={product}
        {...rest}
      />
    ))}
  </ul>
);

function ChangeLine({
  line,
  product,
  money,
  imports,
}: ChangeLinesProps & { line: LogLine }): ReactNode {
  const { before, after } = shownIn(line);

  return (
    <li className="hover:bg-ui-bg-base-hover grid min-h-8 grid-cols-[minmax(0,1fr)_auto_auto_3.5rem] items-center gap-x-3 rounded-md px-2 md:grid-cols-[minmax(0,1fr)_6.5rem_5.5rem_5.5rem_3.5rem_5.5rem]">
      <Text size="small" leading="compact" className="truncate">
        {line.kind === "draft" ? plural(Number(line.after), "Variant") : line.variant?.title}{" "}
        <span className="text-ui-fg-subtle md:hidden">{KIND[line.kind]}</span>
      </Text>
      <Text size="small" leading="compact" className="text-ui-fg-subtle max-md:hidden">
        {KIND[line.kind]}
      </Text>
      <Figure value={before} money={money} className="text-ui-fg-subtle" />
      <Figure value={after} money={money} className={clx(line.waits && "text-ui-fg-subtle")} />
      <span className="flex justify-end max-md:hidden">
        <PriceChange before={amountOf(before)} after={amountOf(after)} />
      </span>
      <span className="flex justify-end">
        <Fate line={line} product={product} imports={imports} />
      </span>
    </li>
  );
}

/** A draft counts its Variants, and a price that stays has only one number to show. */
export const shownIn = ({ kind, before, after }: LogLine): Pick<LogLine, "before" | "after"> => {
  switch (kind) {
    case "draft":
      return {};
    case "price":
      return { ...(before === undefined ? null : { before }), after: after ?? "none" };
    case "proposal withdrawn":
      return after === undefined ? {} : { after };
    default:
      return {
        ...(before === undefined ? null : { before }),
        ...(after === undefined ? null : { after }),
      };
  }
};

const amountOf = (value: Value): number | null => (Number.isFinite(value) ? Number(value) : null);

/** A price in the currency of the shop, or a SKU, a barcode or an option as it is. */
export const textOf = (value: Value, money: Money): string => {
  const amount = amountOf(value);
  if (amount !== null) {
    return money(amount);
  }

  return value === "none" ? "No price" : String(value ?? "");
};

function Figure({
  value,
  money,
  className,
}: {
  value: Value;
  money: Money;
  className?: string;
}): ReactNode {
  const text = textOf(value, money);

  return (
    <Text
      size="small"
      leading="compact"
      title={text}
      className={clx("truncate text-right tabular-nums", className)}
    >
      {text}
    </Text>
  );
}

function Fate({
  line,
  product,
  imports,
}: {
  line: LogLine;
  product: LogProduct;
  imports: CatalogImports | undefined;
}): ReactNode {
  if (line.waits && !imports) {
    return (
      <Text as="span" size="small" leading="compact" className="text-ui-fg-subtle">
        Will wait
      </Text>
    );
  }
  if (line.proposal === "approved") {
    return (
      <Text as="span" size="small" leading="compact" className="text-ui-fg-subtle">
        Approved
      </Text>
    );
  }
  if (line.proposal !== "waits" || !line.variant || !imports) {
    return null;
  }

  return (
    <ApproveButton
      variantId={line.variant.id}
      price={amountOf(line.after)}
      name={`${product.title} ${line.variant.title ?? ""}`}
      imports={imports}
    />
  );
}

/** Quiet text in its column, with room around it for a finger. */
export function ApproveButton({
  variantId,
  price,
  name,
  imports,
}: {
  variantId: string;
  price: number | null;
  name: string;
  imports: CatalogImports;
}): ReactNode {
  const isApproving = imports.isApproving(variantId);

  return (
    <button
      type="button"
      aria-label={`Approve ${name}`}
      disabled={imports.isBusy}
      onClick={() => imports.approve([{ variant_id: variantId, price }])}
      className="txt-compact-small-plus text-ui-fg-interactive hover:not-disabled:after:bg-ui-bg-interactive/10 focus-visible:shadow-borders-focus disabled:text-ui-fg-disabled relative rounded-sm whitespace-nowrap outline-hidden after:absolute after:-inset-x-2 after:-inset-y-1.5 after:rounded-md"
    >
      {isApproving ? "Approving…" : "Approve"}
    </button>
  );
}

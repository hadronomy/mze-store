import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LogLine, LogProduct } from "../../../api/admin/catalog/types";
import type { CatalogImports } from "../../lib/catalog";
import { plural } from "../../lib/format";
import type { Money } from "../../lib/format";
import { Approval, Done } from "./approval";
import { Row } from "./row";

type Value = LogLine["after"];

export interface ChangeLinesProps {
  readonly product: LogProduct;
  readonly money: Money;
  /** Absent in a preview, where nothing waits yet. */
  readonly imports?: CatalogImports;
}

/** What an Operator meets most often comes first, because the filter lists them in this order. */
export const KIND = {
  tax: "Tax",
  price: "Price",
  "new Variant": "New Variant",
  draft: "New draft",
  SKU: "SKU",
  barcode: "Barcode",
  options: "Options",
  title: "Title",
  text: "Text",
  "Supplier Brand": "Supplier Brand",
  images: "Images",
  "removed Variant": "Removed",
  "left the shop": "Left the shop",
  "came back": "Came back",
  "proposal withdrawn": "Price stays",
} satisfies Record<LogLine["kind"], string>;

/** The name of one line. A Product that waits to leave is still there. */
export const kindOf = ({ kind, variant, waits }: LogLine): string => {
  if (kind === "left the shop" && waits) {
    return "Leaves the shop";
  }

  return kind === "proposal withdrawn" && !variant ? "Stays" : KIND[kind];
};

/** What changed in one Product. Its name and its picture stand on the first line. */
export const ChangeLines = ({ product, money, imports }: ChangeLinesProps): ReactNode => (
  <ul aria-label={product.title} className="border-t">
    {product.lines.map((line, index) => {
      const { before, after } = shownIn(line);

      return (
        <li key={`${line.kind} ${line.variant?.id} ${line.waits}`}>
          <Row
            {...(index === 0 && {
              product: {
                title: product.exists ? (
                  <Link to={`/products/${product.id}`} className="hover:text-ui-fg-interactive">
                    {product.title}
                  </Link>
                ) : (
                  product.title
                ),
                thumbnail: product.thumbnail,
              },
            })}
            variant={
              line.kind === "draft" ? plural(Number(line.after), "Variant") : line.variant?.title
            }
            kind={kindOf(line)}
            before={before === undefined ? undefined : textOf(before, money)}
            after={after === undefined ? undefined : textOf(after, money)}
            isWaiting={line.waits === true}
            change={{ before: amountOf(before), after: amountOf(after) }}
            action={<Fate line={line} product={product} imports={imports} />}
          />
        </li>
      );
    })}
  </ul>
);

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
    return <Done isShown>Will wait</Done>;
  }
  if (!line.proposal || !imports) {
    return null;
  }

  return (
    <Approval
      approval={
        line.variant
          ? { variant_id: line.variant.id, price: amountOf(line.after) }
          : { product_id: product.id }
      }
      name={`${product.title} ${line.variant?.title ?? ""}`}
      imports={imports}
      isApproved={line.proposal === "approved"}
    />
  );
}

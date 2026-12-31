import { Button, Container, Input, Text, clx } from "@medusajs/ui";
import { TriangleRightMini } from "@medusajs/icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { LogEntry, LogProduct } from "../../../api/admin/catalog/types";
import { completeEntry, log } from "../../lib/catalog";
import type { CatalogImports } from "../../lib/catalog";
import { formatMoment, plural } from "../../lib/format";
import type { Money } from "../../lib/format";
import { ChangeLines } from "./change-lines";
import { ShowMore } from "./select-block";

/** What each import changed, the newest first. The search is a part of the address, so a page can link to it. */
export function ImportLog({
  imports,
  money,
}: {
  imports: CatalogImports;
  money: Money;
}): ReactNode {
  const [params, setParams] = useSearchParams();
  const q = params.get("q")?.trim() ?? "";
  const { data, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery(
    log(imports.version, q),
  );
  const entries = data?.pages.flatMap(({ catalog_imports }) => catalog_imports);

  return (
    <Container className="overflow-clip p-0">
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3">
        <div className="flex flex-1 gap-x-2 whitespace-nowrap">
          <Text size="small" leading="compact" weight="plus">
            Changes
          </Text>
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            Prices without tax
          </Text>
        </div>
        <Input
          type="search"
          size="small"
          aria-label="Find a Product"
          placeholder="Find a Product…"
          value={params.get("q") ?? ""}
          onChange={({ target }) =>
            setParams(target.value ? { q: target.value } : {}, { replace: true })
          }
        />
      </div>
      {entries?.map((entry, index) => (
        <Entry
          key={entry.id}
          entry={entry}
          problems={newProblems(entry, entries.slice(index + 1))}
          isFiltered={q !== ""}
          imports={imports}
          money={money}
        />
      ))}
      {(error || entries?.length === 0) && (
        <Text size="small" leading="compact" className="text-ui-fg-subtle border-t px-6 py-4">
          {error?.message ??
            (q ? "No change of a Product with this name." : "Nothing changed yet.")}
        </Text>
      )}
      {hasNextPage && (
        <div className="border-t">
          <ShowMore isLoading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            Show older changes
          </ShowMore>
        </div>
      )}
    </Container>
  );
}

function Entry({
  entry,
  problems: found,
  isFiltered,
  imports,
  money,
}: {
  entry: LogEntry;
  problems: LogEntry["problems"];
  isFiltered: boolean;
  imports: CatalogImports;
  money: Money;
}): ReactNode {
  const [isOpen, setIsOpen] = useState(true);
  const [isComplete, setIsComplete] = useState(false);
  const complete = useQuery({ ...completeEntry(entry.id), enabled: isComplete });
  const products = complete.data?.catalog_import.products ?? entry.products;
  const more = entry.product_count - products.length;
  // The search is about Products of the shop, and a problem can be about one that never came in.
  const problems = isFiltered ? [] : found;
  const isEmpty = products.length === 0 && problems.length === 0;

  return (
    <section
      className={clx(
        "border-t",
        entry.id === imports.startedId &&
          "transition-colors duration-1000 ease-out motion-reduce:transition-none [@starting-style]:bg-ui-bg-highlight",
      )}
    >
      <div className="bg-ui-bg-subtle sticky top-0 z-[1] flex min-h-11 items-center gap-3 pr-6">
        <button
          type="button"
          aria-expanded={isOpen}
          disabled={isEmpty}
          onClick={() => setIsOpen(!isOpen)}
          className="focus-visible:shadow-borders-focus flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 rounded-md py-2 pl-6 text-left outline-hidden"
        >
          <TriangleRightMini
            className={clx(
              "text-ui-fg-muted -ml-1 shrink-0",
              isOpen && "rotate-90",
              isEmpty && "invisible",
            )}
          />
          <span className="flex flex-1 gap-x-2 whitespace-nowrap">
            <Text as="span" size="small" leading="compact" weight="plus" className="tabular-nums">
              {formatMoment(entry.started_at)}
            </Text>
            <Text as="span" size="small" leading="compact" className="text-ui-fg-subtle">
              {entry.operator}
            </Text>
          </span>
          <Text
            as="span"
            size="small"
            leading="compact"
            className={clx(
              "max-md:w-full max-md:pl-6",
              entry.state === "failed" ? "text-ui-fg-error" : "text-ui-fg-subtle",
            )}
          >
            {summaryOf(entry, problems.length)}
          </Text>
        </button>
        {entry.can_undo && (
          <Button
            size="small"
            variant="secondary"
            disabled={imports.isBusy}
            onClick={() => imports.undo(entry.id)}
          >
            Undo
          </Button>
        )}
      </div>
      {isOpen && (
        <>
          {products.map((product) => (
            <ProductLines key={product.id} product={product}>
              <ChangeLines product={product} money={money} imports={imports} />
            </ProductLines>
          ))}
          {problems.map(({ odooId, name, reason }) => (
            <ProductLines key={odooId} product={{ title: name }}>
              <Text size="small" leading="compact" className="px-2 py-2">
                <span className="text-ui-tag-orange-text">Not imported.</span>{" "}
                <span className="text-ui-fg-subtle">{reason}</span>
              </Text>
            </ProductLines>
          ))}
          {more > 0 &&
            (isFiltered ? (
              <Text size="small" leading="compact" className="text-ui-fg-subtle border-t px-6 py-3">
                {more} more with this name
              </Text>
            ) : (
              <div className="border-t">
                <ShowMore isLoading={complete.isFetching} onClick={() => setIsComplete(true)}>
                  Show all {entry.product_count} Products
                </ShowMore>
              </div>
            ))}
        </>
      )}
    </section>
  );
}

/** Odoo keeps a problem until somebody corrects it, so only the first import that met it tells about it. */
const newProblems = (
  { problems }: LogEntry,
  older: ReadonlyArray<LogEntry>,
): LogEntry["problems"] => {
  const before = older.find(({ state, undoes }) => state === "done" && undoes === null);

  return problems.filter(
    ({ odooId, reason }) =>
      !before?.problems.some((known) => known.odooId === odooId && known.reason === reason),
  );
};

const summaryOf = (entry: LogEntry, problemCount: number): string => {
  switch (entry.state) {
    case "running":
      return "Runs now";
    case "failed":
      return entry.error ?? "Stopped";
    case "done":
      return [
        ...(entry.undoes === null ? [] : ["Undo"]),
        plural(entry.product_count, "Product"),
        ...(problemCount === 0 ? [] : [plural(problemCount, "new problem")]),
      ].join(", ");
  }
};

/** The name on the left, and what happened to it on the right. */
export const ProductLines = ({
  product: { id, title },
  isIndented = true,
  children,
}: {
  product: Partial<Pick<LogProduct, "id">> & Pick<LogProduct, "title">;
  /** Under the arrow of an import. */
  isIndented?: boolean;
  children: ReactNode;
}): ReactNode => (
  <div
    className={clx(
      "grid border-t px-6 py-1.5 pr-4 md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]",
      isIndented && "md:pl-12",
    )}
  >
    <Text size="small" leading="compact" weight="plus" className="py-1.5 pr-3">
      {id ? (
        <Link to={`/products/${id}`} className="hover:text-ui-fg-interactive">
          {title}
        </Link>
      ) : (
        title
      )}
    </Text>
    <div className="min-w-0">{children}</div>
  </div>
);

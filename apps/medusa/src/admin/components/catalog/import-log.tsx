import { History, TriangleRightMini } from "@medusajs/icons";
import { Button, Container, Text, clx } from "@medusajs/ui";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";
import type { LogEntry } from "../../../api/admin/catalog/types";
import { completeEntry, log } from "../../lib/catalog";
import type { CatalogImports } from "../../lib/catalog";
import type { CatalogFilters, CatalogQuery } from "../../lib/catalog-filters";
import { formatMoment, plural } from "../../lib/format";
import type { Money } from "../../lib/format";
import { ChangeLines } from "./change-lines";
import { Fold } from "./fold";
import { PRESS, STALE, TURN } from "./motion";
import { COLUMNS, HEAD, LANE, REST } from "./row";
import { ShowMore } from "./select-block";
import { Only } from "../only";

/** What each import changed, the newest first. */
export function ImportLog({
  imports,
  filters,
  money,
}: {
  imports: CatalogImports;
  filters: CatalogFilters;
  money: Money;
}): ReactNode {
  const { data, error, isPlaceholderData, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(log(imports.version, filters.query));
  const entries = data?.pages.flatMap(({ catalog_imports }) => catalog_imports);

  return (
    // The heads below stick above their rows, and never above a menu of the page.
    <Container className="isolate overflow-clip p-0">
      <div className={HEAD}>
        <span className={LANE}>
          <History />
        </span>
        <Text size="small" leading="compact" weight="plus">
          Changes
        </Text>
        <Text size="small" leading="compact" className="text-ui-fg-subtle flex-1 text-right">
          Prices without tax
        </Text>
      </div>
      <div aria-busy={isPlaceholderData} className={STALE}>
        {entries?.map((entry, index) => (
          <Entry
            key={entry.id}
            entry={entry}
            problems={filters.isActive ? [] : newProblems(entry, entries.slice(index + 1))}
            imports={imports}
            query={filters.query}
            money={money}
          />
        ))}
      </div>
      {error || (entries?.length === 0 && !hasNextPage) ? (
        <div className="flex min-h-14 items-center gap-2 border-t px-6 pl-14">
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {error?.message ?? (filters.isActive ? "No change matches." : "Nothing changed yet.")}
          </Text>
          {filters.isActive && (
            <Button size="small" variant="transparent" className={PRESS} onClick={filters.clear}>
              Clear the search
            </Button>
          )}
        </div>
      ) : null}
      {hasNextPage && (
        <ShowMore isLoading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
          Show older changes
        </ShowMore>
      )}
    </Container>
  );
}

function Entry({
  entry,
  problems,
  imports,
  query,
  money,
}: {
  entry: LogEntry;
  problems: LogEntry["problems"];
  imports: CatalogImports;
  query: CatalogQuery;
  money: Money;
}): ReactNode {
  const [{ isOpen, isInstant }, setFold] = useState({ isOpen: true, isInstant: false });
  const [isComplete, setIsComplete] = useState(false);
  const complete = useQuery({
    ...completeEntry(imports.version, entry.id, query),
    enabled: isComplete,
  });
  const products = complete.data?.catalog_import.products ?? entry.products;
  const more = entry.product_count - products.length;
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
          // A key press has no click count.
          onClick={({ detail }) => setFold({ isOpen: !isOpen, isInstant: detail === 0 })}
          className="focus-visible:shadow-borders-focus flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md py-2 pl-6 text-left outline-hidden"
        >
          <span
            className={clx(LANE, !isInstant && TURN, isOpen && "rotate-90", isEmpty && "invisible")}
          >
            <TriangleRightMini />
          </span>
          <span className="flex min-w-0 flex-1 justify-between gap-x-3 gap-y-0.5 max-md:flex-col">
            <span className="flex min-w-0 gap-x-2 whitespace-nowrap">
              <Text as="span" size="small" leading="compact" weight="plus" className="tabular-nums">
                {formatMoment(entry.started_at)}
              </Text>
              <Text as="span" size="small" leading="compact" className="text-ui-fg-subtle truncate">
                {entry.is_automatic ? "Automatic" : entry.operator}
              </Text>
            </span>
            <Text
              as="span"
              size="small"
              leading="compact"
              className={entry.state === "failed" ? "text-ui-fg-error" : "text-ui-fg-subtle"}
            >
              {summaryOf(entry, problems.length)}
            </Text>
          </span>
        </button>
        {entry.can_undo && (
          <Only can="import.run">
            <Button
              size="small"
              variant="secondary"
              className={PRESS}
              disabled={imports.isBusy}
              onClick={() => imports.undo(entry.id)}
            >
              Undo
            </Button>
          </Only>
        )}
      </div>
      <Fold isOpen={isOpen} isInstant={isInstant}>
        {products.map((product) => (
          <ChangeLines key={product.id} product={product} money={money} imports={imports} />
        ))}
        {problems.map((problem) => (
          <NotImported key={problem.odooId} problem={problem} />
        ))}
        {more > 0 && (
          <ShowMore isLoading={complete.isFetching} onClick={() => setIsComplete(true)}>
            Show all {entry.product_count} Products
          </ShowMore>
        )}
      </Fold>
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

const NotImported = ({
  problem: { name, reason },
}: {
  problem: LogEntry["problems"][number];
}): ReactNode => (
  <div className={clx(COLUMNS, "min-h-12 border-t py-2")}>
    <Text size="small" leading="compact" weight="plus" className="col-start-3 md:truncate">
      {name}
    </Text>
    <Text size="small" leading="compact" className={REST}>
      <span className="text-ui-tag-orange-text">Not imported.</span>{" "}
      <span className="text-ui-fg-subtle">{reason}</span>
    </Text>
  </div>
);

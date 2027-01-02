import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ExclamationCircle, Eye } from "@medusajs/icons";
import { Button, Container, DataTable, Heading, Text, clx } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LatestImport, PreviewResponse } from "../../../api/admin/catalog/types";
import { Approval, Done } from "../../components/catalog/approval";
import { ChangeLines } from "../../components/catalog/change-lines";
import { ImportLog } from "../../components/catalog/import-log";
import { PRESS, STALE } from "../../components/catalog/motion";
import { HEAD, LANE, Row } from "../../components/catalog/row";
import { Search } from "../../components/catalog/search";
import { SelectBlock } from "../../components/catalog/select-block";
import { CatalogTabs } from "../../components/catalog/tabs";
import { overview, useCatalogImports, usePreview, usePublish } from "../../lib/catalog";
import type { CatalogImports } from "../../lib/catalog";
import { useCatalogFilters } from "../../lib/catalog-filters";
import { formatDistance, formatMoment, moneyIn, plural } from "../../lib/format";
import type { Money } from "../../lib/format";
import { answerOf, useOdoo } from "../../lib/odoo";
import { Only } from "../../components/only";

export const config = defineRouteConfig({ label: "Catalog", nested: "/products" });

/** Brings Odoo into the shop: first what waits for an Operator, then everything that changed. */
function CatalogPage(): ReactNode {
  const imports = useCatalogImports();
  const filters = useCatalogFilters();
  const { data, error, isPlaceholderData } = useQuery(overview(imports.version, filters.query));
  const preview = usePreview();
  const publish = usePublish();
  const failure = imports.error ?? error;
  const money = moneyIn(data?.currency_code ?? "eur");

  return (
    <div className="flex flex-col gap-y-3">
      <CatalogTabs />
      <Container className="p-0">
        <DataTable instance={filters.table}>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-6 py-4">
            <Search filters={filters}>
              <Heading>Catalog</Heading>
              <Text
                size="small"
                className={clx(
                  "tabular-nums md:truncate",
                  failure || imports.latest?.state === "failed"
                    ? "text-ui-fg-error"
                    : "text-ui-fg-subtle",
                )}
              >
                {failure?.message ?? <Status imports={imports} />}
              </Text>
            </Search>
            <div className="flex items-center gap-2">
              <Button
                size="small"
                variant="secondary"
                className={PRESS}
                disabled={imports.isBusy}
                isLoading={preview.isPending}
                onClick={() => preview.mutate()}
              >
                See changes first
              </Button>
              <Only can="import.run">
                <Button
                  size="small"
                  className={PRESS}
                  isLoading={imports.isBusy}
                  onClick={() => {
                    preview.reset();
                    imports.start();
                  }}
                >
                  Import from Odoo
                </Button>
              </Only>
            </div>
          </div>
          <DataTable.FilterBar />
        </DataTable>
      </Container>

      {preview.data && <Preview preview={preview.data} money={money} onClose={preview.reset} />}

      {data && (
        <div
          aria-busy={isPlaceholderData}
          className={clx("flex flex-col gap-y-3 empty:hidden", STALE)}
        >
          <Only can="import.run">
            <SelectBlock
              items={data.waiting}
              idOf={({ variant_id, after }) => `${variant_id} ${after}`}
              total={data.waiting_count}
              titleOf={(count) =>
                count === 1 ? "1 change waits for you" : `${count} changes wait for you`
              }
              // A held price can be a typing error in Odoo, so nobody approves one without a look.
              isSelectedAtFirst={({ before }) => before === null}
              action="Approve"
              isBusy={imports.isBusy}
              onAction={(selected) =>
                imports.approve(
                  selected.map(({ variant_id, after }) => ({ variant_id, price: after })),
                )
              }
              isDone={({ variant_id }) => imports.isApproved(variant_id)}
            >
              {(waiting, lane, isLeaving) => (
                <Row
                  lane={lane}
                  product={{ title: waiting.product_title, thumbnail: waiting.thumbnail }}
                  variant={
                    <>
                      {waiting.variant_title}{" "}
                      <span className="text-ui-fg-muted max-md:hidden">{waiting.sku}</span>
                    </>
                  }
                  kind={waiting.before === null ? "New Variant" : "Price"}
                  before={waiting.before === null ? undefined : money(waiting.before)}
                  after={waiting.after === null ? "No price" : money(waiting.after)}
                  change={waiting}
                  action={
                    <Approval
                      approval={{ variant_id: waiting.variant_id, price: waiting.after }}
                      name={`${waiting.product_title} ${waiting.variant_title ?? ""}`}
                      imports={imports}
                      isApproved={isLeaving}
                    />
                  }
                />
              )}
            </SelectBlock>

            <SelectBlock
              items={data.leaving}
              idOf={({ id }) => id}
              total={data.leaving_count}
              titleOf={(count) =>
                count === 1
                  ? "1 Product waits to leave the shop"
                  : `${count} Products wait to leave the shop`
              }
              note="Odoo does not sell them any more. Shoppers can still buy them."
              // So many at once can be a mistake in Odoo.
              isSelectedAtFirst={() => false}
              action="Approve"
              isBusy={imports.isBusy}
              onAction={(selected) =>
                imports.approve(selected.map(({ id }) => ({ product_id: id })))
              }
              isDone={({ id }) => imports.isApproved(id)}
            >
              {({ id, title, thumbnail, variant_count: count }, lane, isLeaving) => (
                <Row
                  lane={lane}
                  product={{ title, thumbnail }}
                  variant={plural(count, "Variant")}
                  kind="Leaves the shop"
                  action={
                    <Approval
                      approval={{ product_id: id }}
                      name={`that ${title} leaves the shop`}
                      imports={imports}
                      isApproved={isLeaving}
                    />
                  }
                />
              )}
            </SelectBlock>
          </Only>
          <Only can="products.publish">
            <SelectBlock
              items={data.drafts.complete}
              idOf={({ id }) => id}
              total={data.drafts.complete_count}
              titleOf={(count) =>
                count === 1 ? "1 draft is complete" : `${count} drafts are complete`
              }
              note={
                data.drafts.incomplete_count > 0 && (
                  <Link to="/catalog/information" className="hover:text-ui-fg-base">
                    {data.drafts.incomplete_count} more are not complete
                  </Link>
                )
              }
              isSelectedAtFirst={() => true}
              action="Publish"
              isBusy={publish.isPending}
              isDisabled={imports.isBusy}
              onAction={(selected) => publish.mutate(selected.map(({ id }) => id))}
              isDone={({ id }) => publish.variables?.includes(id) === true}
            >
              {({ title, thumbnail, prices }, lane, isLeaving) => (
                <Row
                  lane={lane}
                  product={{ title, thumbnail }}
                  variant={plural(prices.length, "Variant")}
                  kind="Draft"
                  after={`${new Set(prices).size > 1 ? "from " : ""}${money(Math.min(...prices))}`}
                  action={<Done isShown={isLeaving}>Published</Done>}
                />
              )}
            </SelectBlock>
          </Only>

          {data.problems.length > 0 && !filters.isActive && <Problems problems={data.problems} />}
        </div>
      )}

      <ImportLog imports={imports} filters={filters} money={money} />
    </div>
  );
}

/** How the shop stands with Odoo, until this page starts an import of its own. */
function Status({ imports }: { imports: CatalogImports }): ReactNode {
  const { latest, startedId, isBusy } = imports;
  const { data: odoo } = useOdoo(imports.version);
  if (!odoo || isBusy || (latest && latest.id === startedId)) {
    return statusOf(latest);
  }
  const { status } = odoo;

  return (
    <Link to="/settings/odoo" className="hover:text-ui-fg-base">
      {status.state === "answered"
        ? `Follows Odoo. Checked ${formatDistance(status.checked_at)}.`
        : `${answerOf(odoo).title}. ${latest?.is_automatic ? "" : statusOf(latest)}`}
    </Link>
  );
}

const statusOf = (latest: LatestImport | null | undefined): string => {
  if (latest === undefined) {
    return "Loading…";
  }
  if (latest === null) {
    return "Nothing was imported yet.";
  }
  switch (latest.state) {
    case "running":
      return latest.undoes === null ? "Reading Odoo…" : "Taking the import back…";
    case "failed":
      return latest.error ?? "The latest import stopped.";
    case "done": {
      const changes = latest.created + latest.updated;
      const result = changes === 0 ? "nothing changed" : `${plural(changes, "Product")} changed`;

      return `${latest.undoes === null ? "Imported" : "Undone"}: ${formatMoment(latest.started_at)}, ${result}`;
    }
  }
};

function Preview({
  preview,
  money,
  onClose,
}: {
  preview: PreviewResponse;
  money: Money;
  onClose: () => void;
}): ReactNode {
  const { products, product_count: count, problems } = preview;

  return (
    <Container className="p-0">
      <div className={HEAD}>
        <span className={LANE}>
          <Eye />
        </span>
        <div className="flex flex-1 flex-wrap gap-x-2">
          <Text size="small" leading="compact" weight="plus">
            {count === 0 ? "Nothing would change" : `${plural(count, "Product")} would change`}
          </Text>
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {problems.length === 0
              ? "The shop did not change yet."
              : `The shop did not change yet. ${plural(problems.length, "problem")} in Odoo.`}
          </Text>
        </div>
        <Button size="small" variant="secondary" className={PRESS} onClick={onClose}>
          Close
        </Button>
      </div>
      {products.map((product) => (
        <ChangeLines key={product.id} product={product} money={money} />
      ))}
      {count > products.length && (
        <Text size="small" leading="compact" className="text-ui-fg-subtle border-t py-3 pl-14">
          {count - products.length} more
        </Text>
      )}
    </Container>
  );
}

const Problems = ({ problems }: { problems: PreviewResponse["problems"] }): ReactNode => (
  <Container className="p-0">
    <div className={HEAD}>
      <span className={clx(LANE, "text-ui-tag-orange-icon")}>
        <ExclamationCircle />
      </span>
      <div className="flex flex-1 flex-wrap gap-x-2">
        <Text size="small" leading="compact" weight="plus">
          {plural(problems.length, "Product")} to correct in Odoo
        </Text>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          The shop keeps the last good version.
        </Text>
      </div>
    </div>
    <ul>
      {problems.map(({ odooId, name, reason }) => (
        <li key={odooId} className="border-t py-3 pl-14 pr-6">
          <Text size="small" leading="compact" weight="plus">
            {name}
          </Text>
          <Text size="small" className="text-ui-fg-subtle max-w-[70ch]">
            {reason}
          </Text>
        </li>
      ))}
    </ul>
  </Container>
);

export default CatalogPage;

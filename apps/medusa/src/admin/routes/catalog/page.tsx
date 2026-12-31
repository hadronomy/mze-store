import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, Text, clx } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type {
  CompleteDraft,
  LatestImport,
  PreviewResponse,
  WaitingPrice,
} from "../../../api/admin/catalog/types";
import { ChangeLines } from "../../components/catalog/change-lines";
import { ImportLog, ProductLines } from "../../components/catalog/import-log";
import { PriceChange } from "../../components/catalog/price-change";
import { SelectBlock } from "../../components/catalog/select-block";
import { Thumbnail } from "../../components/catalog/thumbnail";
import { overview, useCatalogImports, usePreview, usePublish } from "../../lib/catalog";
import { formatMoment, moneyIn, plural } from "../../lib/format";
import type { Money } from "../../lib/format";

export const config = defineRouteConfig({ label: "Catalog", nested: "/products" });

/** Brings Odoo into the shop: first what waits for an Operator, then everything that changed. */
function CatalogPage(): ReactNode {
  const imports = useCatalogImports();
  const { data, error } = useQuery(overview(imports.version));
  const preview = usePreview();
  const publish = usePublish();
  const failure = imports.error ?? error;
  const money = moneyIn(data?.currency_code ?? "eur");

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="flex flex-wrap items-center gap-3 px-6 py-4">
        <div className="min-w-48 flex-1">
          <Heading>Catalog</Heading>
          <Text
            size="small"
            className={clx(
              "tabular-nums",
              failure || imports.latest?.state === "failed"
                ? "text-ui-fg-error"
                : "text-ui-fg-subtle",
            )}
          >
            {failure?.message ?? statusOf(imports.latest)}
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          disabled={imports.isBusy}
          isLoading={preview.isPending}
          onClick={() => preview.mutate()}
        >
          See changes first
        </Button>
        <Button
          size="small"
          isLoading={imports.isBusy}
          onClick={() => {
            preview.reset();
            imports.start();
          }}
        >
          Import from Odoo
        </Button>
      </Container>

      {preview.data && <Preview preview={preview.data} money={money} onClose={preview.reset} />}

      {data && data.waiting.length > 0 && (
        <SelectBlock
          items={data.waiting}
          idOf={({ variant_id, after }) => `${variant_id} ${after}`}
          title={
            data.waiting.length === 1
              ? "1 change waits for you"
              : `${data.waiting.length} changes wait for you`
          }
          // A held price can be a typing error in Odoo, so nobody approves one without a look.
          isSelectedAtFirst={({ before }) => before === null}
          action="Approve"
          isBusy={imports.isBusy}
          onAction={(selected) =>
            imports.approve(selected.map(({ variant_id, after }) => ({ variant_id, price: after })))
          }
        >
          {(waiting) => <Waiting waiting={waiting} money={money} />}
        </SelectBlock>
      )}

      {data && data.drafts.complete.length > 0 && (
        <SelectBlock
          items={data.drafts.complete}
          idOf={({ id }) => id}
          title={
            data.drafts.complete.length === 1
              ? "1 draft is complete"
              : `${data.drafts.complete.length} drafts are complete`
          }
          note={
            data.drafts.incomplete_count > 0
              ? `${data.drafts.incomplete_count} more need a text, an image or a price`
              : undefined
          }
          isSelectedAtFirst={() => true}
          action="Publish"
          isBusy={publish.isPending}
          isDisabled={imports.isBusy}
          onAction={(selected) => publish.mutate(selected.map(({ id }) => id))}
        >
          {(draft) => <Draft draft={draft} money={money} />}
        </SelectBlock>
      )}

      {data && data.problems.length > 0 && <Problems problems={data.problems} />}

      <ImportLog imports={imports} money={money} />
    </div>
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

const Waiting = ({ waiting, money }: { waiting: WaitingPrice; money: Money }): ReactNode => (
  <>
    <Thumbnail src={waiting.thumbnail} />
    <span className="min-w-0 flex-1">
      <Text size="small" leading="compact" className="truncate">
        <span className="font-medium">{waiting.product_title}</span> {waiting.variant_title}
      </Text>
      <Text size="small" leading="compact" className="text-ui-fg-subtle truncate">
        {waiting.before === null ? "New Variant" : "Price"}
        {waiting.sku && ` · SKU ${waiting.sku}`}
      </Text>
    </span>
    <span className="grid grid-cols-[auto_auto] gap-x-3 text-right md:grid-cols-[5.5rem_5.5rem_3.5rem]">
      <Text size="small" leading="compact" className="text-ui-fg-subtle tabular-nums">
        {waiting.before !== null && money(waiting.before)}
      </Text>
      <Text size="small" leading="compact" className="tabular-nums">
        {waiting.after === null ? "No price" : money(waiting.after)}
      </Text>
      <span className="flex justify-end max-md:hidden">
        <PriceChange before={waiting.before} after={waiting.after} />
      </span>
    </span>
  </>
);

const Draft = ({ draft, money }: { draft: CompleteDraft; money: Money }): ReactNode => (
  <>
    <Thumbnail src={draft.thumbnail} />
    <span className="min-w-0 flex-1">
      <Text size="small" leading="compact" weight="plus" className="truncate">
        {draft.title}
      </Text>
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        {plural(draft.prices.length, "Variant")}
      </Text>
    </span>
    <Text size="small" leading="compact" className="tabular-nums">
      {new Set(draft.prices).size > 1 && "from "}
      {money(Math.min(...draft.prices))}
    </Text>
  </>
);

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
      <div className="flex min-h-14 items-center gap-3 px-6 py-3">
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
        <Button size="small" variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
      {products.map((product) => (
        <ProductLines key={product.id} product={{ title: product.title }} isIndented={false}>
          <ChangeLines product={product} money={money} />
        </ProductLines>
      ))}
      {count > products.length && (
        <Text size="small" leading="compact" className="text-ui-fg-subtle border-t px-6 py-3">
          {count - products.length} more
        </Text>
      )}
    </Container>
  );
}

const Problems = ({ problems }: { problems: PreviewResponse["problems"] }): ReactNode => (
  <Container className="divide-y p-0">
    <div className="flex min-h-14 flex-wrap items-center gap-x-2 px-6 py-3">
      <Text size="small" leading="compact" weight="plus">
        {plural(problems.length, "Product")} to correct in Odoo
      </Text>
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        The shop keeps the last good version.
      </Text>
    </div>
    <ul className="divide-y">
      {problems.map(({ odooId, name, reason }) => (
        <li key={odooId} className="px-6 py-3">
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

import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types";
import { Button, clx, Container, Heading, Text } from "@medusajs/ui";
import { format } from "@mze-store/catalog/content";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { CatalogProductResponse, LogLine } from "../../api/admin/catalog/types";
import { Approval } from "../components/catalog/approval";
import { kindOf, shownIn, textOf } from "../components/catalog/change-lines";
import { catalogProduct, latestChangesOf, useCatalogImports } from "../lib/catalog";
import { formatMoment, moneyIn } from "../lib/format";
import type { Money } from "../lib/format";

const MOST_LINES = 5;

export const config = defineWidgetConfig({
  // `migration-scripts/005-product-page.ts` says where it stands, by this id.
  id: "mze:catalog-product",
  zone: "product.details.side.after",
});

/** What Odoo means for this Product: what it still needs, what waits, and what changed lately. */
function CatalogProductWidget({ data: product }: DetailWidgetProps<AdminProduct>): ReactNode {
  const imports = useCatalogImports();
  const { data, error } = useQuery(catalogProduct(imports.version, product.id, product.updated_at));
  const { data: changes } = useQuery(latestChangesOf(imports.version, product.id));
  const money = moneyIn(data?.currency_code ?? "eur");
  const lines = (changes?.catalog_imports ?? []).flatMap((entry) =>
    entry.products.flatMap((changed) =>
      changed.lines.flatMap((line) => (line.proposal === "waits" ? [] : { entry, line })),
    ),
  );

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Catalog</Heading>
        {lines.length > 0 && (
          <Button size="small" variant="transparent" className="-mr-2" asChild>
            <Link to={`/catalog?q=${encodeURIComponent(product.title)}`}>All changes</Link>
          </Button>
        )}
      </div>
      <Text size="small" className="text-ui-fg-subtle px-6 py-4">
        {error?.message ?? (data ? readinessOf(data, product.status === "published") : "Loading…")}
      </Text>
      {data && data.shopper_prices.length > 0 && (
        <div className="px-6 py-4">
          <Text size="small" leading="compact" weight="plus">
            What a Shopper pays
          </Text>
          <ul className="mt-3 flex flex-col gap-y-3">
            {data.shopper_prices.map(({ place, price }) => (
              <li
                key={`${place} ${price?.tax.percent}`}
                className="flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <Text size="small" leading="compact">
                    {place}
                  </Text>
                  <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1">
                    {price ? `${price.tax.name} ${price.tax.percent} %` : "Odoo has no tax rule"}
                  </Text>
                </div>
                <div className="whitespace-nowrap text-right tabular-nums">
                  <Text
                    size="small"
                    leading="compact"
                    className={clx(!price && "text-ui-fg-error")}
                  >
                    {price ? between(price, money) : "Not sold"}
                  </Text>
                  {price?.unit && (
                    <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1">
                      {between(price.unit, money)} / {format(price.unit.measure)}
                    </Text>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data?.waits_to_leave && (
        <div className="flex items-center gap-3 px-6 py-3">
          <Text size="small" leading="compact" className="min-w-0 flex-1">
            Odoo does not sell it any more. Shoppers can still buy it.
          </Text>
          <Approval
            approval={{ product_id: product.id }}
            name={`that ${product.title} leaves the shop`}
            imports={imports}
          />
        </div>
      )}
      {data && data.waiting.length > 0 && (
        <ul className="divide-y">
          {data.waiting.map((waiting) => (
            <li key={waiting.variant_id} className="flex items-center gap-3 px-6 py-3">
              <Text size="small" leading="compact" className="min-w-0 flex-1 truncate">
                {waiting.variant_title ?? "Price"}
              </Text>
              <Text size="small" leading="compact" className="text-ui-fg-subtle tabular-nums">
                {waiting.before !== null && `${money(waiting.before)} → `}
                {waiting.after === null ? "No price" : `${money(waiting.after)} + tax`}
              </Text>
              <Approval
                approval={{ variant_id: waiting.variant_id, price: waiting.after }}
                name={waiting.variant_title ?? product.title}
                imports={imports}
              />
            </li>
          ))}
        </ul>
      )}
      {lines.length > 0 && (
        <ul className="flex flex-col gap-y-2 px-6 py-4">
          {lines.slice(0, MOST_LINES).map(({ entry, line }) => (
            <li
              key={`${entry.id} ${line.kind} ${line.variant?.id} ${line.waits}`}
              className="flex justify-between gap-3"
            >
              <Text size="small" leading="compact">
                {describe(line, money)}
              </Text>
              <Text
                size="small"
                leading="compact"
                className="text-ui-fg-subtle whitespace-nowrap tabular-nums"
              >
                {formatMoment(entry.started_at)}
              </Text>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}

const between = (
  { lowest, highest }: { readonly lowest: number; readonly highest: number },
  money: Money,
): string => [...new Set([lowest, highest])].map(money).join(" – ");

const listed = new Intl.ListFormat("en");

const readinessOf = (
  { is_in_odoo: isInOdoo, missing }: CatalogProductResponse,
  isPublished: boolean,
): string => {
  if (!isInOdoo) {
    return "This Product is not in Odoo, so it cannot be published.";
  }
  if (missing.length > 0) {
    return `${isPublished ? "Needs" : "Before you publish it, it needs"} ${listed.format(missing)}.`;
  }

  return isPublished
    ? "Follows the prices, codes and taxes of Odoo."
    : "Complete. You can publish it.";
};

const describe = (line: LogLine, money: Money): string => {
  const { before, after } = shownIn(line);
  const values = [before, after].flatMap((value) =>
    value === undefined ? [] : textOf(value, money),
  );

  return [line.variant?.title, kindOf(line), values.join(" → ")].filter(Boolean).join(" · ");
};

export default CatalogProductWidget;

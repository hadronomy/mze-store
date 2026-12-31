import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { Lines, Listing } from "@mze-store/catalog";
import type { ListingChange, Variant } from "@mze-store/catalog";
import { Schema } from "effect";
import type { LogEntry, LogLine, LogProduct } from "~/api/admin/catalog/types";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import type { StoredImport } from "~/modules/catalog/service";
import { findSettings, readRecords } from "./shop";

const decodeChange = Schema.decodeUnknownSync(Listing.Change);

interface Wanted {
  /** Only what happened to these Products. */
  readonly productIds?: ReadonlyArray<string>;
  /** The most Products to show for each import. */
  readonly products: number;
}

/** Turns stored imports into what an Operator reads, with the names of today. */
export async function describeImports(
  container: MedusaContainer,
  imports: ReadonlyArray<StoredImport>,
  { productIds, products }: Wanted,
): Promise<Array<LogEntry>> {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const only = productIds && new Set(productIds);
  const entries = imports.map((record) => {
    const groups = record.change === null ? [] : Lines.of(decodeChange(record.change));
    const matching = groups.filter(({ product }) => !only || only.has(product));
    return { record, count: matching.length, shown: matching.slice(0, products) };
  });
  const [names, operators, undoable] = await Promise.all([
    readNames(
      container,
      entries.flatMap(({ shown }) => shown),
    ),
    readOperators(
      container,
      imports.map(({ started_by }) => started_by),
    ),
    catalog.undoableImport(),
  ]);

  return entries.map(({ record, count, shown }) => ({
    id: record.id,
    state: record.state,
    undoes: record.undoes,
    problems: record.problems,
    error: record.error,
    started_at: record.created_at.toISOString(),
    operator: operators.get(record.started_by) ?? null,
    can_undo: record.id === undoable?.id,
    products: named(shown, names),
    product_count: count,
  }));
}

/** Turns a change that nobody made yet into the same form. */
export async function describeChange(
  container: MedusaContainer,
  change: ListingChange,
  products: number,
) {
  const groups = Lines.of(change);
  const shown = groups.slice(0, products);
  const { titles } = await readNames(container, shown);

  return {
    products: named(shown, { titles, variants: new Map() }),
    product_count: groups.length,
  };
}

interface Names {
  readonly titles: ReadonlyMap<string, string>;
  /** The Variants as they are now, to tell what became of a proposal. */
  readonly variants: ReadonlyMap<string, Variant>;
}

const named = (
  groups: ReadonlyArray<Lines.Group>,
  { titles, variants }: Names,
): ReadonlyArray<LogProduct> =>
  groups
    .map(({ product, title, lines }) => ({
      id: product,
      title: titles.get(product) ?? title ?? "Deleted Product",
      lines: lines.map((line) => withFate(line, variants)),
    }))
    .toSorted(Lines.byTitle);

const withFate = (line: Lines.Line, variants: Names["variants"]): LogLine => {
  const now = line.waits && line.variant ? variants.get(line.variant.id) : undefined;
  if (now === undefined) {
    return line;
  }
  if (now.proposal !== undefined) {
    return now.proposal === line.after ? { ...line, proposal: "waits" } : line;
  }

  return (now.price ?? "none") === line.after ? { ...line, proposal: "approved" } : line;
};

async function readNames(
  container: MedusaContainer,
  groups: ReadonlyArray<Lines.Group>,
): Promise<Names> {
  const ids = [...new Set(groups.map(({ product }) => product))];
  if (ids.length === 0) {
    return { titles: new Map(), variants: new Map() };
  }
  const { Product, Variant } = await readRecords(container, await findSettings(container), ids);

  return {
    titles: new Map(Product.map(({ id, title }) => [id, title])),
    variants: new Map(Variant.map((variant) => [variant.id, variant])),
  };
}

async function readOperators(container: MedusaContainer, ids: ReadonlyArray<string>) {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "user",
    fields: ["id", "email", "first_name"],
    filters: { id: [...new Set(ids)] },
  });

  return new Map(data.map(({ id, email, first_name }) => [id, first_name || email]));
}

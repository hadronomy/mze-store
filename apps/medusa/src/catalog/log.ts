import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { Lines, Listing } from "@mze-store/catalog";
import type { ListingChange, Product, ProductId, Variant } from "@mze-store/catalog";
import { Schema } from "effect";
import type { LogEntry, LogLine, LogProduct, LogResponse } from "~/api/admin/catalog/types";
import { CATALOG_MODULE } from "~/modules/catalog";
import type { CatalogModuleService } from "~/modules/catalog";
import type { StoredImport } from "~/modules/catalog/service";
import { wantsSomeChanges } from "./filter";
import type { Filter } from "./filter";
import { findSettings, readRecords } from "./shop";

const decodeChange = Schema.decodeUnknownSync(Listing.Change);

interface Wanted {
  readonly filter: Filter;
  /** The most Products to show for each import. */
  readonly products: number;
}

/** The most imports that one request looks through, so a rare filter cannot read the whole log at once. */
const MOST_IMPORTS = 200;

/** One page of the log. It can be short, or empty, before the end of the log: `next_offset` tells. */
export async function readLog(
  container: MedusaContainer,
  { limit, offset, ...wanted }: Wanted & { limit: number; offset: number },
): Promise<LogResponse> {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const entries: Array<LogEntry> = [];
  // One more than a page, to know whether another page follows.
  const batch = limit + 1;

  for (let start = offset; ; start += batch) {
    const stored = await catalog.listLog(wanted.filter, batch, start);
    for (const entry of await describeImports(container, stored, wanted)) {
      if (entries.length === limit) {
        return { catalog_imports: entries, next_offset: start + indexOf(stored, entry) };
      }
      entries.push(entry);
    }
    if (stored.length < batch) {
      return { catalog_imports: entries, next_offset: null };
    }
    if (start + batch - offset >= MOST_IMPORTS) {
      return { catalog_imports: entries, next_offset: start + batch };
    }
  }
}

const indexOf = (stored: ReadonlyArray<StoredImport>, { id }: LogEntry) =>
  stored.findIndex((record) => record.id === id);

/** Turns stored imports into what an Operator reads, with the names of today. */
export async function describeImports(
  container: MedusaContainer,
  imports: ReadonlyArray<StoredImport>,
  { filter, products }: Wanted,
): Promise<Array<LogEntry>> {
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE);
  const found = imports.map((record) => ({ record, groups: findGroups(record, filter) }));
  const [names, operators, undoable] = await Promise.all([
    readNames(
      container,
      // Only the shop knows what became of a proposal, so that filter needs every Product.
      found.flatMap(({ groups }) => (filter.proposal ? groups : groups.slice(0, products))),
    ),
    readOperators(
      container,
      imports.map(({ started_by }) => started_by),
    ),
    catalog.undoableImport(),
  ]);

  return found.flatMap(({ record, groups: all }) => {
    const groups = filter.proposal
      ? keepLines(
          all,
          (line, product) => withFate(line, product, names).proposal === filter.proposal,
        )
      : all;
    if (groups.length === 0 && wantsSomeChanges(filter)) {
      return [];
    }

    return {
      id: record.id,
      state: record.state,
      undoes: record.undoes,
      problems: record.problems,
      error: record.error,
      started_at: record.created_at.toISOString(),
      operator: operators.get(record.started_by) ?? null,
      can_undo: record.id === undoable?.id,
      products: named(groups.slice(0, products), names),
      product_count: groups.length,
    };
  });
}

function findGroups(
  { change }: StoredImport,
  { products, kinds, proposal }: Filter,
): ReadonlyArray<Lines.Group> {
  if (change === null) {
    return [];
  }
  const groups = Lines.of(decodeChange(change)).filter(
    ({ product }) => products?.has(product) ?? true,
  );

  return kinds || proposal
    ? keepLines(
        groups,
        ({ kind, waits }) => (kinds?.has(kind) ?? true) && (!proposal || waits === true),
      )
    : groups;
}

const keepLines = (
  groups: ReadonlyArray<Lines.Group>,
  isWanted: (line: Lines.Line, product: ProductId) => boolean,
): ReadonlyArray<Lines.Group> =>
  groups.flatMap((group) => {
    const lines = group.lines.filter((line) => isWanted(line, group.product));

    return lines.length === 0 ? [] : { ...group, lines };
  });

/** Turns a change that nobody made yet into the same form. */
export async function describeChange(
  container: MedusaContainer,
  change: ListingChange,
  products: number,
) {
  const groups = Lines.of(change);
  const shown = groups.slice(0, products);
  const names = await readNames(container, shown);

  return {
    // Nothing waits yet, so there is no proposal to follow.
    products: named(shown, { titles: names.titles, listing: NOTHING }),
    product_count: groups.length,
  };
}

interface Names {
  readonly titles: ReadonlyMap<string, Pick<LogProduct, "title" | "thumbnail">>;
  /** The shop as it is now, to tell what became of a proposal. */
  readonly listing: {
    readonly products: ReadonlyMap<string, Product>;
    readonly variants: ReadonlyMap<string, Variant>;
  };
}
const NOTHING: Names["listing"] = { products: new Map(), variants: new Map() };

const named = (groups: ReadonlyArray<Lines.Group>, names: Names): ReadonlyArray<LogProduct> =>
  groups
    .map(({ product, title, lines }) => ({
      id: product,
      title: names.titles.get(product)?.title ?? title ?? "Deleted Product",
      thumbnail: names.titles.get(product)?.thumbnail ?? null,
      exists: names.titles.has(product),
      lines: lines.map((line) => withFate(line, product, names)),
    }))
    .toSorted(Lines.byTitle);

const withFate = (line: Lines.Line, product: ProductId, { listing }: Names): LogLine => {
  if (!line.waits) {
    return line;
  }
  if (!line.variant) {
    const { channel, proposal } = listing.products.get(product) ?? {};
    return proposal === "leave"
      ? { ...line, proposal: "waits" }
      : { ...line, ...(channel === undefined ? { proposal: "approved" } : null) };
  }
  const now = listing.variants.get(line.variant.id);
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
    return { titles: new Map(), listing: NOTHING };
  }
  const [{ Product, Variant }, { data: products }] = await Promise.all([
    findSettings(container).then((settings) => readRecords(container, settings, ids)),
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "product",
      fields: ["id", "title", "thumbnail"],
      filters: { id: ids },
    }),
  ]);

  return {
    titles: new Map(products.map((product) => [product.id, product])),
    listing: {
      products: new Map(Product.map((product) => [product.id, product])),
      variants: new Map(Variant.map((variant) => [variant.id, variant])),
    },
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

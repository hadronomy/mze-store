import type { Context, InferTypeOf } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import { ProductId, Roles, VariantId } from "@mze-store/catalog";
import type { History, Import } from "@mze-store/catalog";
import { Schema } from "effect";
import { isDeepStrictEqual } from "node:util";
import type { Filter } from "~/catalog/filter";
import { wantsSomeChanges } from "~/catalog/filter";
import CatalogImport from "~/modules/catalog/models/catalog-import";
import CatalogMapping from "~/modules/catalog/models/catalog-mapping";
import CatalogOdooProduct from "~/modules/catalog/models/catalog-odoo-product";

/** One Odoo Product, and what an Operator decided about its attributes. */
export interface OdooProduct {
  /** The Integration Key. */
  readonly key: string;
  readonly odooId: number;
  readonly facts: Roles.Facts;
  readonly roles: Roles.Roles;
}
export type RolesDecision = Pick<OdooProduct, "key" | "roles">;

const readFacts = Schema.decodeUnknownSync(Roles.Facts);
const readRoles = Schema.decodeUnknownSync(
  Schema.Struct({ chosen: Schema.Array(Schema.Tuple([Schema.String, Roles.Decision])) }),
);

export type StoredImport = InferTypeOf<typeof CatalogImport>;
export type CatalogImportRecord = Omit<StoredImport, "change" | "product_ids">;

/** Without `change`, which can hold the whole catalog. */
const SUMMARY = [
  "id",
  "state",
  "started_by",
  "seen_at",
  "finished_at",
  "created",
  "updated",
  "unchanged",
  "skipped",
  "problems",
  "undoes",
  "error",
  "created_at",
] as const;

/** An import shows a sign of life much more often, so a longer silence means that the process is gone. */
const SILENCE_MS = 60 * 1000;

const identityOf = (key: string, part: string) => `${key}/${part}`;

const startedAs = ({ importedAt, operators }: Filter) => ({
  ...(importedAt ? { created_at: importedAt } : null),
  ...(operators ? { started_by: [...operators] } : null),
});

export default class CatalogModuleService extends MedusaService({
  CatalogImport,
  CatalogMapping,
  CatalogOdooProduct,
}) {
  async listMappings(): Promise<Array<History.Mapping>> {
    const stored = await this.listCatalogMappings();

    return stored.map(({ kind, odoo_key: odooKey, odoo_id: odooId, part, medusa_id: medusaId }) =>
      kind === "product"
        ? { kind, odooKey, odooId, part, medusaId: ProductId.make(medusaId) }
        : { kind, odooKey, odooId, part, medusaId: VariantId.make(medusaId) },
    );
  }

  /** Every Odoo Product that is or was for sale, or only those with one of the keys. */
  async listOdooProducts(keys?: ReadonlyArray<string>): Promise<Array<OdooProduct>> {
    const stored = await this.listCatalogOdooProducts(keys ? { odoo_key: [...keys] } : {});

    return stored.map(({ odoo_key: key, odoo_id: odooId, facts, roles }) => ({
      key,
      odooId,
      facts: readFacts(facts),
      roles: Object.fromEntries(readRoles(roles).chosen),
    }));
  }

  /** Saves what an import saw. Most Products never change, so it writes only those that did. */
  async rememberOdooProducts(seen: ReadonlyArray<History.Seen>): Promise<void> {
    const stored = new Map(
      (await this.listCatalogOdooProducts({})).map((product) => [product.odoo_key, product]),
    );
    const fresh = seen.map(({ odooKey, odooId, facts: { name, attributes, variants } }) => ({
      odoo_key: odooKey,
      odoo_id: odooId,
      facts: { name, attributes, variants },
    }));

    await this.createCatalogOdooProducts(fresh.filter(({ odoo_key: key }) => !stored.has(key)));
    await this.updateCatalogOdooProducts(
      fresh.flatMap((product) => {
        const before = stored.get(product.odoo_key);

        return before &&
          !(before.odoo_id === product.odoo_id && isDeepStrictEqual(before.facts, product.facts))
          ? [{ ...product, id: before.id }]
          : [];
      }),
    );
  }

  async decideRoles(decisions: ReadonlyArray<RolesDecision>): Promise<void> {
    const stored = await this.listCatalogOdooProducts(
      { odoo_key: decisions.map(({ key }) => key) },
      { select: ["id", "odoo_key"] },
    );
    const ids = new Map(stored.map(({ id, odoo_key: key }) => [key, id]));

    await this.updateCatalogOdooProducts(
      decisions.flatMap(({ key, roles }) => {
        const id = ids.get(key);

        return id === undefined ? [] : [{ id, roles: { chosen: Object.entries(roles) } }];
      }),
    );
  }

  /** Saves what an import is about to do. A new mapping replaces the earlier one of the same Odoo record and part. */
  @InjectTransactionManager()
  async recordIntent(
    importId: string,
    { change, productIds }: { change: Schema.JsonObject; productIds: ReadonlyArray<ProductId> },
    mappings: ReadonlyArray<History.Mapping>,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    await this.updateCatalogImports(
      { id: importId, change, product_ids: [...productIds] },
      context,
    );
    if (mappings.length === 0) {
      return;
    }

    const fresh = new Set(mappings.map(({ odooKey, part }) => identityOf(odooKey, part)));
    const sameKeys = await this.listCatalogMappings(
      { odoo_key: mappings.map(({ odooKey }) => odooKey) },
      { select: ["id", "odoo_key", "part"] },
      context,
    );
    await this.deleteCatalogMappings(
      sameKeys.flatMap(({ id, odoo_key: key, part }) =>
        fresh.has(identityOf(key, part)) ? id : [],
      ),
      context,
    );
    await this.createCatalogMappings(
      mappings.map(({ kind, odooKey, odooId, part, medusaId }) => ({
        kind,
        odoo_key: odooKey,
        part,
        odoo_id: odooId,
        medusa_id: medusaId,
      })),
      context,
    );
  }

  /**
   * Starts an import, or returns the one that runs already. With `undoes`, it
   * takes an earlier one back. Without an Operator, it is automatic.
   */
  async beginImport(
    operatorId: string | null,
    undoes: string | null = null,
  ): Promise<{ record: CatalogImportRecord; isNew: boolean }> {
    const running = await this.runningImport();
    if (running) {
      return { record: running, isNew: false };
    }

    try {
      return {
        record: await this.createCatalogImports({
          started_by: operatorId,
          undoes,
          seen_at: new Date(),
        }),
        isNew: true,
      };
    } catch (error) {
      // The database allows one running import, so another request can win here.
      const winner = await this.runningImport();
      if (!winner) {
        throw error;
      }

      return { record: winner, isNew: false };
    }
  }

  /** The import that runs. When its process is gone, it stopped, and this writes that down. */
  private async runningImport(): Promise<CatalogImportRecord | undefined> {
    const [running] = await this.listCatalogImports(
      { state: "running" },
      { select: [...SUMMARY], take: 1 },
    );
    if (running && Date.now() - running.seen_at.getTime() >= SILENCE_MS) {
      await this.failImport(running.id, "The server stopped during this import.");
      return undefined;
    }

    return running;
  }

  async latestImport(): Promise<CatalogImportRecord | null> {
    await this.runningImport();
    const [latest] = await this.listCatalogImports(
      {},
      { select: [...SUMMARY], take: 1, order: { created_at: "DESC" } },
    );

    return latest ?? null;
  }

  /** The latest full read of Odoo that ended well. Its problems are the ones that remain. */
  async latestRead(): Promise<CatalogImportRecord | null> {
    const [latest] = await this.listCatalogImports(
      { state: "done", undoes: null },
      { select: [...SUMMARY], take: 1, order: { created_at: "DESC" } },
    );

    return latest ?? null;
  }

  /**
   * The import that an Operator can take back: the latest one that changed
   * something. Nothing newer builds on it, so the result is exact.
   */
  async undoableImport(): Promise<StoredImport | null> {
    await this.runningImport();
    const [latest] = await this.listCatalogImports(
      { change: { $ne: null } },
      { take: 1, order: { created_at: "DESC" } },
    );

    return latest && latest.state !== "running" && latest.undoes === null ? latest : null;
  }

  /**
   * The log, newest first. An import that changed nothing says nothing, and
   * neither does an automatic one that still runs.
   *
   * The database knows the Products of an import, but not the kinds of its
   * changes, so an import in the result can still have nothing for the filter.
   */
  async listLog(filter: Filter, limit: number, offset: number): Promise<Array<StoredImport>> {
    const { products } = filter;

    return this.listCatalogImports(
      {
        ...(products ? { product_ids: { $overlap: [...products] } } : null),
        ...(wantsSomeChanges(filter)
          ? { change: { $ne: null } }
          : {
              $or: [
                { change: { $ne: null } },
                { state: "failed" },
                { state: "running", started_by: { $ne: null } },
              ],
            }),
        ...startedAs(filter),
      },
      { take: limit, skip: offset, order: { created_at: "DESC" } },
    );
  }

  /** One import, unless the filter leaves it out by its time or its Operator. */
  async findImport(id: string, filter: Filter): Promise<StoredImport | undefined> {
    const [found] = await this.listCatalogImports({ id, ...startedAs(filter) });

    return found;
  }

  async showLife(id: string): Promise<void> {
    await this.updateCatalogImports({ id, seen_at: new Date() });
  }

  async finishImport(id: string, { problems, ...counts }: Import.Report): Promise<void> {
    const { undoes } = await this.updateCatalogImports({
      id,
      ...counts,
      problems: [...problems],
      state: "done",
      finished_at: new Date(),
    });
    if (undoes === null) {
      await this.forgetQuiet(id, ["done", "failed"]);
    }
  }

  async failImport(id: string, error: string): Promise<void> {
    await this.updateCatalogImports({ id, state: "failed", error, finished_at: new Date() });
    await this.forgetQuiet(id, ["failed"]);
  }

  /** The automatic imports before this one that changed nothing. There are hundreds each day, and only the latest says something. */
  private async forgetQuiet(id: string, states: ReadonlyArray<"done" | "failed">): Promise<void> {
    const quiet = await this.listCatalogImports(
      { id: { $ne: id }, started_by: null, change: null, state: [...states] },
      { select: ["id"] },
    );
    await this.deleteCatalogImports(quiet.map((record) => record.id));
  }

  /** The changes of the shop after `from`, the oldest first, and the latest one of all time. */
  async changesSince(from: Date) {
    const select: Array<"created_at" | "product_ids"> = ["created_at", "product_ids"];
    const [since, [latest]] = await Promise.all([
      this.listCatalogImports(
        { change: { $ne: null }, created_at: { $gte: from } },
        { select, order: { created_at: "ASC" } },
      ),
      this.listCatalogImports(
        { change: { $ne: null } },
        { select, take: 1, order: { created_at: "DESC" } },
      ),
    ]);
    const describe = ({
      created_at,
      product_ids,
    }: Pick<StoredImport, (typeof select)[number]>) => ({
      at: created_at.toISOString(),
      product_count: product_ids.length,
    });

    return { since: since.map(describe), latest: latest ? describe(latest) : null };
  }
}

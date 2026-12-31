import type { Context, InferTypeOf, MedusaContainer } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import { ProductId, VariantId } from "@mze-store/catalog";
import type { History, Import } from "@mze-store/catalog";
import type { Schema } from "effect";
import type { OdooConnection } from "~/catalog/odoo";
import CatalogImport from "~/modules/catalog/models/catalog-import";
import CatalogMapping from "~/modules/catalog/models/catalog-mapping";
import type { CatalogOptions } from "~/modules/catalog/types";

export type CatalogImportRecord = Omit<InferTypeOf<typeof CatalogImport>, "change">;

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
  "error",
  "created_at",
] as const;

/** An import shows a sign of life much more often, so a longer silence means that the process is gone. */
const SILENCE_MS = 60 * 1000;

export default class CatalogModuleService extends MedusaService({ CatalogImport, CatalogMapping }) {
  readonly odoo: OdooConnection;

  constructor(container: MedusaContainer, { odoo }: CatalogOptions) {
    super(container);
    this.odoo = odoo;
  }

  async listMappings(): Promise<Array<History.Mapping>> {
    const stored = await this.listCatalogMappings();

    return stored.map(({ kind, odoo_key: odooKey, odoo_id: odooId, medusa_id: medusaId }) =>
      kind === "product"
        ? { kind, odooKey, odooId, medusaId: ProductId.make(medusaId) }
        : { kind, odooKey, odooId, medusaId: VariantId.make(medusaId) },
    );
  }

  /** Saves what an import is about to do. A new mapping replaces the earlier one of the same Odoo record. */
  @InjectTransactionManager()
  async recordIntent(
    importId: string,
    change: Schema.JsonObject,
    mappings: ReadonlyArray<History.Mapping>,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    await this.updateCatalogImports({ id: importId, change }, context);
    if (mappings.length === 0) {
      return;
    }

    const replaced = await this.listCatalogMappings(
      { odoo_key: mappings.map(({ odooKey }) => odooKey) },
      { select: ["id"] },
      context,
    );
    await this.deleteCatalogMappings(
      replaced.map(({ id }) => id),
      context,
    );
    await this.createCatalogMappings(
      mappings.map(({ kind, odooKey, odooId, medusaId }) => ({
        kind,
        odoo_key: odooKey,
        odoo_id: odooId,
        medusa_id: medusaId,
      })),
      context,
    );
  }

  /** Starts an import, or returns the one that runs already. */
  async beginImport(operatorId: string): Promise<{ record: CatalogImportRecord; isNew: boolean }> {
    const running = await this.runningImport();
    if (running) {
      if (Date.now() - running.seen_at.getTime() < SILENCE_MS) {
        return { record: running, isNew: false };
      }
      await this.failImport(running.id, "The server stopped during this import.");
    }

    try {
      return {
        record: await this.createCatalogImports({ started_by: operatorId, seen_at: new Date() }),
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

  private async runningImport(): Promise<CatalogImportRecord | undefined> {
    const [running] = await this.listCatalogImports(
      { state: "running" },
      { select: [...SUMMARY], take: 1 },
    );

    return running;
  }

  async latestImport(): Promise<CatalogImportRecord | null> {
    const [latest] = await this.listCatalogImports(
      {},
      { select: [...SUMMARY], take: 1, order: { created_at: "DESC" } },
    );

    return latest ?? null;
  }

  async showLife(id: string): Promise<void> {
    await this.updateCatalogImports({ id, seen_at: new Date() });
  }

  async finishImport(id: string, { problems, ...counts }: Import.Report): Promise<void> {
    await this.updateCatalogImports({
      id,
      ...counts,
      problems: [...problems],
      state: "done",
      finished_at: new Date(),
    });
  }

  async failImport(id: string, error: string): Promise<void> {
    await this.updateCatalogImports({ id, state: "failed", error, finished_at: new Date() });
  }
}

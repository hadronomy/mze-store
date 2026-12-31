import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261231165731 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "catalog_import" add column if not exists "product_ids" text[] not null default '{}', add column if not exists "undoes" text null;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_catalog_import_product_ids" ON "catalog_import" USING GIN ("product_ids") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_catalog_import_product_ids";`);
    this.addSql(
      `alter table if exists "catalog_import" drop column if exists "product_ids", drop column if exists "undoes";`,
    );
  }
}

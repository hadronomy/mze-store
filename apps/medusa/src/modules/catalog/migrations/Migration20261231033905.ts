import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261231033905 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "catalog_mapping" drop constraint if exists "catalog_mapping_medusa_id_unique";`,
    );
    this.addSql(
      `alter table if exists "catalog_mapping" drop constraint if exists "catalog_mapping_odoo_key_unique";`,
    );
    this.addSql(
      `alter table if exists "catalog_import" drop constraint if exists "catalog_import_running_unique";`,
    );
    this.addSql(
      `create table if not exists "catalog_import" ("id" text not null, "state" text check ("state" in ('running', 'done', 'failed')) not null default 'running', "started_by" text not null, "seen_at" timestamptz not null, "finished_at" timestamptz null, "created" integer not null default 0, "updated" integer not null default 0, "unchanged" integer not null default 0, "skipped" integer not null default 0, "problems" jsonb not null default '[]', "change" jsonb null, "error" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "catalog_import_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_catalog_import_deleted_at" ON "catalog_import" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_catalog_import_running_unique" ON "catalog_import" ("state") WHERE state = 'running' AND deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "catalog_mapping" ("id" text not null, "kind" text check ("kind" in ('product', 'variant')) not null, "odoo_key" text not null, "odoo_id" integer not null, "medusa_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "catalog_mapping_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_catalog_mapping_odoo_key_unique" ON "catalog_mapping" ("odoo_key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_catalog_mapping_medusa_id_unique" ON "catalog_mapping" ("medusa_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_catalog_mapping_deleted_at" ON "catalog_mapping" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "catalog_import" cascade;`);

    this.addSql(`drop table if exists "catalog_mapping" cascade;`);
  }
}

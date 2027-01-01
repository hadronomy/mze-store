import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101184042 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "catalog_mapping" drop constraint if exists "catalog_mapping_odoo_key_part_unique";`,
    );
    this.addSql(
      `alter table if exists "catalog_odoo_product" drop constraint if exists "catalog_odoo_product_odoo_key_unique";`,
    );
    this.addSql(
      `create table if not exists "catalog_odoo_product" ("id" text not null, "odoo_key" text not null, "odoo_id" integer not null, "facts" jsonb not null, "roles" jsonb not null default '{"chosen":[]}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "catalog_odoo_product_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_catalog_odoo_product_odoo_key_unique" ON "catalog_odoo_product" ("odoo_key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_catalog_odoo_product_deleted_at" ON "catalog_odoo_product" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(`drop index if exists "IDX_catalog_mapping_odoo_key_unique";`);

    this.addSql(
      `alter table if exists "catalog_mapping" add column if not exists "part" text not null default '';`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_catalog_mapping_odoo_key_part_unique" ON "catalog_mapping" ("odoo_key", "part") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "catalog_odoo_product" cascade;`);

    this.addSql(`drop index if exists "IDX_catalog_mapping_odoo_key_part_unique";`);
    this.addSql(`alter table if exists "catalog_mapping" drop column if exists "part";`);

    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_catalog_mapping_odoo_key_unique" ON "catalog_mapping" ("odoo_key") WHERE deleted_at IS NULL;`,
    );
  }
}

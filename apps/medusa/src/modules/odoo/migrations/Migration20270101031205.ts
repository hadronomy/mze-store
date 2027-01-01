import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101031205 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "odoo_stock" ("id" text not null, "keep_back" integer not null default 1, "read_at" timestamptz null, "reason" text null, "changed_at" timestamptz null, "changed_count" integer not null default 0, "uncounted_count" integer not null default 0, "signalled_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "odoo_stock_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_odoo_stock_deleted_at" ON "odoo_stock" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `create table if not exists "online_allocation" ("id" text not null, "inventory_item_id" text not null, "quantity" integer not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "online_allocation_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_online_allocation_inventory_item_id_unique" ON "online_allocation" ("inventory_item_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_online_allocation_deleted_at" ON "online_allocation" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "odoo_stock" cascade;`);
    this.addSql(`drop table if exists "online_allocation" cascade;`);
  }
}

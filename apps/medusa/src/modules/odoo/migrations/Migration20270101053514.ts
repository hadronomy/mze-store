import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101053514 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "sync_record" ("id" text not null, "kind" text check ("kind" in ('order', 'parcel', 'cancellation', 'refund')) not null, "key" text not null, "order_id" text not null, "happened_at" timestamptz not null, "state" text check ("state" in ('waiting', 'accepted', 'refused', 'dropped')) not null default 'waiting', "request" jsonb null, "tries" integer not null default 0, "next_try_at" timestamptz not null, "reason" text null, "accepted_at" timestamptz null, "counted_at" timestamptz null, "sale_name" text null, "invoice_id" integer null, "invoice_number" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "sync_record_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_sync_record_order_id" ON "sync_record" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_sync_record_deleted_at" ON "sync_record" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_sync_record_kind_key_unique" ON "sync_record" ("kind", "key") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "sync_record" cascade;`);
  }
}

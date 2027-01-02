import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270102085533 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "carrier_account" ("id" text not null, "sealed" text not null, "services" text[] not null, "typed_at" timestamptz not null, "accepted_at" timestamptz not null, "refused_at" timestamptz null, "refusal" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "carrier_account_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_carrier_account_deleted_at" ON "carrier_account" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "carrier_account" cascade;`);
  }
}

import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270102090740 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "carrier_rule" ("id" text not null, "carrier" text not null, "service" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "carrier_rule_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_carrier_rule_deleted_at" ON "carrier_rule" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "carrier_rule" cascade;`);
  }
}

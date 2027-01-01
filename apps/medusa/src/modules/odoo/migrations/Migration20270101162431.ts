import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101162431 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "untaxed_province" drop constraint if exists "untaxed_province_province_unique";`,
    );
    this.addSql(
      `create table if not exists "untaxed_province" ("id" text not null, "province" text not null, "reason" text check ("reason" in ('no rule', 'another rule', 'no delivery tax')) not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "untaxed_province_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_untaxed_province_province_unique" ON "untaxed_province" ("province") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_untaxed_province_deleted_at" ON "untaxed_province" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "untaxed_province" cascade;`);
  }
}

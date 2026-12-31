import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261231203917 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "odoo_contact" ("id" text not null, "state" text check ("state" in ('answered', 'silent', 'stuck', 'off')) not null, "since" timestamptz not null, "seen_at" timestamptz not null, "ended_at" timestamptz null, "reason" text null, "operator_id" text null, "undid" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "odoo_contact_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_odoo_contact_deleted_at" ON "odoo_contact" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "odoo_contact" cascade;`);
  }
}

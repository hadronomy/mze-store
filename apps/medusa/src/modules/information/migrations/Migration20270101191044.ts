import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101191044 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "odoo_image" drop constraint if exists "odoo_image_url_unique";`,
    );
    this.addSql(
      `create table if not exists "odoo_image" ("id" text not null, "url" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "odoo_image_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_odoo_image_url_unique" ON "odoo_image" ("url") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_odoo_image_deleted_at" ON "odoo_image" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "product_information" add column if not exists "odoo_images" text[] null, add column if not exists "odoo_variant_images" jsonb null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "odoo_image" cascade;`);

    this.addSql(
      `alter table if exists "product_information" drop column if exists "odoo_images", drop column if exists "odoo_variant_images";`,
    );
  }
}

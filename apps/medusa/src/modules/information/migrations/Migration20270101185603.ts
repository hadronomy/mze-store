import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101185603 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "product_information" drop constraint if exists "product_information_product_id_unique";`,
    );
    this.addSql(
      `create table if not exists "supplier_brand" ("id" text not null, "name" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "supplier_brand_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_brand_deleted_at" ON "supplier_brand" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "product_information" ("id" text not null, "product_id" text not null, "supplier_brand_id" text null, "odoo_title" text null, "odoo_text" text null, "odoo_supplier_brand_id" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_information_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_product_information_product_id_unique" ON "product_information" ("product_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_product_information_supplier_brand_id" ON "product_information" ("supplier_brand_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_product_information_deleted_at" ON "product_information" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "product_information" add constraint "product_information_supplier_brand_id_foreign" foreign key ("supplier_brand_id") references "supplier_brand" ("id") on update cascade on delete set null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "product_information" drop constraint if exists "product_information_supplier_brand_id_foreign";`,
    );

    this.addSql(`drop table if exists "supplier_brand" cascade;`);

    this.addSql(`drop table if exists "product_information" cascade;`);
  }
}

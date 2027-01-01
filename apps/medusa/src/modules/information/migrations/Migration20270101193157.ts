import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101193157 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "supplier_brand" add column if not exists "maker" text null, add column if not exists "maker_address" text null, add column if not exists "maker_contact" text null, add column if not exists "responsible" text null, add column if not exists "responsible_address" text null, add column if not exists "responsible_contact" text null;`,
    );

    this.addSql(
      `alter table if exists "product_information" add column if not exists "kind" text check ("kind" in ('cosmetic', 'food', 'supplement', 'other')) null, add column if not exists "latin_name" text null, add column if not exists "content_amount" real null, add column if not exists "content_unit" text check ("content_unit" in ('ml', 'g', 'piece')) null, add column if not exists "odoo_news" text[] null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "supplier_brand" drop column if exists "maker", drop column if exists "maker_address", drop column if exists "maker_contact", drop column if exists "responsible", drop column if exists "responsible_address", drop column if exists "responsible_contact";`,
    );

    this.addSql(
      `alter table if exists "product_information" drop column if exists "kind", drop column if exists "latin_name", drop column if exists "content_amount", drop column if exists "content_unit", drop column if exists "odoo_news";`,
    );
  }
}

import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101195913 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "product_information" add column if not exists "snippet_title" text null, add column if not exists "snippet_text" text null, add column if not exists "is_first" boolean not null default false;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "product_information" drop column if exists "snippet_title", drop column if exists "snippet_text", drop column if exists "is_first";`,
    );
  }
}

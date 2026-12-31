import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261231203916 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "catalog_import" alter column "started_by" drop not null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "catalog_import" alter column "started_by" set not null;`);
  }
}

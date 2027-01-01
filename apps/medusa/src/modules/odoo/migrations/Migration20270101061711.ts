import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101061711 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "sync_record" add column if not exists "delivered_at" timestamptz null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "sync_record" drop column if exists "delivered_at";`);
  }
}

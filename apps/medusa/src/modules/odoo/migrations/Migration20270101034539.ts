import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101034539 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "online_allocation" add column if not exists "free" integer not null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "online_allocation" drop column if exists "free";`);
  }
}

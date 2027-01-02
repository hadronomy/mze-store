import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Teaches PostgreSQL to search Spanish words without accents: “jabon” finds “Jabones”.
 * The search provider of Medusa makes this configuration only for English. A migration has
 * it, and not a migration script, so that the integration tests search as the shop does.
 * See ADR-0049.
 */
export class Migration20270101203000 extends Migration {
  override async up(): Promise<void> {
    // The provider asks for it too, and nothing says which migration runs first.
    this.addSql(`create extension if not exists unaccent;`);
    this.addSql(`drop text search configuration if exists medusa_search_spanish;`);
    this.addSql(`create text search configuration medusa_search_spanish (copy = spanish);`);
    this.addSql(
      `alter text search configuration medusa_search_spanish alter mapping for hword, hword_part, word with unaccent, spanish_stem;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop text search configuration if exists medusa_search_spanish;`);
  }
}

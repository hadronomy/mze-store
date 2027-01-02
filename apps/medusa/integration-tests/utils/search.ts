import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

const Columns = z.object({ rows: z.array(z.object({ table: z.string(), column: z.string() })) });
const Count = z.object({ rows: z.tuple([z.object({ count: z.coerce.number() })]) });

/**
 * Looks in every column of the database that can hold a word, and names those that have one.
 *
 * Nobody has to keep a list of tables for it, so a table that nobody thought of shows up too.
 */
export async function columnsWith(
  container: MedusaContainer,
  words: ReadonlyArray<string>,
): Promise<ReadonlyArray<string>> {
  const sql = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const { rows: columns } = Columns.parse(
    await sql.raw(
      `select c.table_name as "table", c.column_name as "column"
       from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
       where table_schema = 'public' and t.table_type = 'BASE TABLE'
         and c.data_type in ('text', 'character varying', 'json', 'jsonb', 'ARRAY')
       order by 1, 2`,
    ),
  );
  const patterns = words.map((word) => `%${word}%`);
  const found: Array<string> = [];
  for (const { table, column } of columns) {
    const {
      rows: [{ count }],
    } = Count.parse(
      await sql.raw("select count(*) from ?? where cast(?? as text) ilike any(?)", [
        table,
        column,
        patterns,
      ]),
    );
    if (count > 0) {
      found.push(`${table}.${column}`);
    }
  }

  return found;
}

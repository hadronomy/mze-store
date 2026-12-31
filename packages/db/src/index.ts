import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import * as schema from "~/schema";

export type Db = NodePgDatabase<typeof schema>;

// The result type is explicit because the inferred one names a type of `pg`. The
// packer cannot write that name, and gives `any` to each consumer instead.
export function createDb(connectionUrl: string): Db {
  return drizzle(connectionUrl, { schema });
}

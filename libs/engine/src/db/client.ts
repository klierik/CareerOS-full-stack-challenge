import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

export function createDb(databaseUrl: string): { db: Database; pool: Pool } {
  const pool = new Pool({
    connectionString: databaseUrl,
    // Bound the pool so a single instance can't exhaust Postgres connections,
    // and reap idle/slow connections instead of leaking or hanging forever.
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  const db = drizzle(pool, { schema });
  return { db, pool };
}

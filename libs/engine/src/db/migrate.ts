import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createDb } from "./client";

export async function runMigrations(databaseUrl: string): Promise<void> {
  const { db, pool } = createDb(databaseUrl);
  const migrationsFolder = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../drizzle"
  );
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}

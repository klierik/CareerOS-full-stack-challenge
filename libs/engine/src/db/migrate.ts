import { migrate } from "drizzle-orm/node-postgres/migrator";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createDb } from "./client";

/**
 * Locate the drizzle migrations folder.
 *
 * In dev, this module runs as its original source file (Vite transpiles
 * `@url-shortener/engine` in place), so `import.meta.url` points at
 * `libs/engine/src/db/migrate.ts` and `../../drizzle` resolves correctly.
 *
 * In the production SSR build, Vite's `ssr.noExternal` inlines this module
 * into the bundled `applications/web/build/server/index.js`, so
 * `import.meta.url` instead points at the bundle's location and the
 * source-relative path no longer resolves. Fall back to a path relative to
 * the process working directory (the Docker image runs `pnpm start` from
 * `applications/web`, with migrations copied to `libs/engine/drizzle`).
 */
function resolveMigrationsFolder(): string {
  const fromSource = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../drizzle"
  );
  if (existsSync(fromSource)) return fromSource;

  const fromCwd = resolve(process.cwd(), "../../libs/engine/drizzle");
  if (existsSync(fromCwd)) return fromCwd;

  return fromSource;
}

export async function runMigrations(databaseUrl: string): Promise<void> {
  const { db, pool } = createDb(databaseUrl);
  const migrationsFolder = resolveMigrationsFolder();
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}

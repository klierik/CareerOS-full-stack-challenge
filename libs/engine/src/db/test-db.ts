import { newDb } from "pg-mem";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import type { Database } from "./client";

/** Build an in-memory Postgres (pg-mem) Drizzle db with the app tables created. */
export function createTestDb(): { db: Database } {
  const mem = newDb();
  mem.public.none(`
    create table urls (
      id uuid primary key,
      code text not null unique,
      url varchar(2048) not null unique,
      created_at timestamptz not null default now()
    );
    create table clicks (
      id uuid primary key,
      url_id uuid not null references urls(id) on delete cascade,
      clicked_at timestamptz not null default now(),
      referrer text,
      user_agent text
    );
    create index clicks_url_id_idx on clicks(url_id);
  `);
  const { Pool } = mem.adapters.createPg();
  const pool = new Pool();

  // --- pg-mem <-> drizzle-orm (node-postgres) compatibility shim ---------------
  // drizzle-orm's node-postgres driver always issues query configs carrying two
  // features pg-mem's fake driver rejects outright:
  //   1. `types.getTypeParser` — a custom wire-format type parser. pg-mem never
  //      does wire-protocol byte parsing (it's a pure in-memory engine handing
  //      back native JS values already), so this option is meaningless to it;
  //      dropping it is a no-op for correctness.
  //   2. `rowMode: "array"` — asks for rows as positional arrays instead of
  //      objects, which drizzle needs to map joined/aliased result sets by
  //      column index (see mapResultRow in drizzle-orm/utils.js). pg-mem's
  //      adapter throws `NotSupported: pg rowMode` unconditionally. We emulate
  //      it ourselves: strip the option so pg-mem returns its normal keyed
  //      objects, then convert each row to an array via `Object.values`,
  //      relying on pg-mem preserving the SELECT list's column order in the
  //      object it builds (which it does — see adapters.ts `adaptResults`).
  // This only patches the test harness (`test-db.ts`); the production
  // repository/schema/client are untouched and exercise the real Drizzle API.
  const rawQuery = pool.query.bind(pool);
  pool.query = (query: unknown, ...rest: unknown[]) => {
    let arrayMode = false;
    if (query && typeof query === "object") {
      const q = { ...(query as Record<string, unknown>) };
      delete q.types;
      if (q.rowMode === "array") {
        arrayMode = true;
        delete q.rowMode;
      }
      query = q;
    }
    const result = rawQuery(query, ...rest);
    if (!arrayMode) return result;
    return Promise.resolve(result).then((res: { rows: Record<string, unknown>[] }) => ({
      ...res,
      rows: res.rows.map((row) => Object.values(row)),
    }));
  };

  const db = drizzle(pool, { schema }) as unknown as Database;
  return { db };
}

import { pgTable, uuid, text, varchar, timestamp, index } from "drizzle-orm/pg-core";

export const urls = pgTable("urls", {
  id: uuid("id").primaryKey(),
  code: text("code").notNull().unique(),
  // Bounded + unique so dedup is enforced atomically by the DB (no TOCTOU) and
  // findByUrl hits an index instead of a sequential scan. 2048 matches the
  // app-level MAX_URL_LENGTH and keeps the value within btree index limits.
  url: varchar("url", { length: 2048 }).notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const clicks = pgTable(
  "clicks",
  {
    id: uuid("id").primaryKey(),
    urlId: uuid("url_id")
      .notNull()
      .references(() => urls.id, { onDelete: "cascade" }),
    clickedAt: timestamp("clicked_at", { withTimezone: true }).notNull().defaultNow(),
    referrer: text("referrer"),
    userAgent: text("user_agent"),
  },
  (table) => [index("clicks_url_id_idx").on(table.urlId)],
);

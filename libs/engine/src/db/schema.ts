import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";

export const urls = pgTable("urls", {
  id: uuid("id").primaryKey(),
  code: text("code").notNull().unique(),
  url: text("url").notNull(),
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

import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const shares = sqliteTable("shares", {
  code: text("code").primaryKey(),
  tank: text("tank").notNull(),
});

export const usage = sqliteTable(
  "usage",
  {
    purpose: text("purpose").notNull(),
    client: text("client").notNull(),
    at: integer("at").notNull(),
  },
  (t) => [index("usage_at").on(t.at), index("usage_client").on(t.purpose, t.client, t.at)],
);

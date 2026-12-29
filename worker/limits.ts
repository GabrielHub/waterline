import type { D1Database } from "@cloudflare/workers-types";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

interface Limit {
  count: number;
  windowMs: number;
}

/** The limit for everyone together is what caps the bill. */
export const LIMITS = {
  ask: {
    client: { count: 20, windowMs: HOUR_MS },
    everyone: { count: 300, windowMs: DAY_MS },
  },
  share: {
    client: { count: 20, windowMs: HOUR_MS },
    everyone: { count: 2000, windowMs: DAY_MS },
  },
} satisfies Record<string, Record<"client" | "everyone", Limit>>;

/** The check and insert run in one SQLite statement, even with concurrent requests. */
export async function spend(db: D1Database, purpose: keyof typeof LIMITS, client: string) {
  const now = Date.now();
  const { client: hourly, everyone: daily } = LIMITS[purpose];
  const [, inserted, oldest] = await db.batch<{ hour: number | null; day: number | null }>([
    db.prepare("DELETE FROM usage WHERE at <= ?").bind(now - DAY_MS),
    db
      .prepare(`INSERT INTO usage(purpose, client, at)
      SELECT ?1, ?2, ?3
      WHERE (SELECT count(*) FROM usage WHERE purpose = ?1 AND client = ?2 AND at > ?4) < ?5
        AND (SELECT count(*) FROM usage WHERE purpose = ?1) < ?6`)
      .bind(purpose, client, now, now - hourly.windowMs, hourly.count, daily.count),
    db
      .prepare(`SELECT
      CASE WHEN count(*) FILTER (WHERE client = ?1 AND at > ?2) >= ?3
        THEN min(at) FILTER (WHERE client = ?1 AND at > ?2) END AS hour,
      CASE WHEN count(*) >= ?4 THEN min(at) END AS day
      FROM usage WHERE purpose = ?5`)
      .bind(client, now - hourly.windowMs, hourly.count, daily.count, purpose),
  ]);
  if (inserted.meta.changes) return 0;
  const { hour, day } = oldest.results[0];
  return Math.ceil(
    Math.max(
      1,
      hour == null ? 0 : hour + hourly.windowMs - now,
      day == null ? 0 : day + daily.windowMs - now,
    ) / 1000,
  );
}

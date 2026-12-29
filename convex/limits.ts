import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";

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

/** Counts one use. Returns 0, or the seconds to wait when a limit has been reached. */
export const spend = internalMutation({
  args: { purpose: v.union(v.literal("ask"), v.literal("share")), client: v.string() },
  returns: v.number(),
  handler: async (ctx, { purpose, client }) => {
    const now = Date.now();
    const limits: [string, Limit][] = [
      [`${purpose}:${client}`, LIMITS[purpose].client],
      [`${purpose}:everyone`, LIMITS[purpose].everyone],
    ];
    const counters = await Promise.all(
      limits.map(async ([key, limit]) => {
        const row = await ctx.db
          .query("usage")
          .withIndex("by_key", (q) => q.eq("key", key))
          .unique();
        const current = row !== null && now - row.startedAt < limit.windowMs;
        return {
          key,
          limit,
          row,
          used: current ? row.count : 0,
          startedAt: current ? row.startedAt : now,
        };
      }),
    );
    const waits = counters
      .filter(({ used, limit }) => used >= limit.count)
      .map(({ startedAt, limit }) => Math.ceil((startedAt + limit.windowMs - now) / 1000));
    if (waits.length) return Math.max(...waits);

    for (const { key, row, used, startedAt } of counters) {
      const next = { key, startedAt, count: used + 1 };
      if (row) await ctx.db.replace("usage", row._id, next);
      else await ctx.db.insert("usage", next);
    }
    return 0;
  },
});

const BATCH = 200;

/** Forgets clients that have not been back for a day. */
export const clear = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db
      .query("usage")
      .withIndex("by_startedAt", (q) => q.lt("startedAt", Date.now() - DAY_MS))
      .take(BATCH);
    for (const row of old) await ctx.db.delete("usage", row._id);
    if (old.length === BATCH) await ctx.scheduler.runAfter(0, internal.limits.clear, {});
    return null;
  },
});

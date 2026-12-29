import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

const SHORTEST = 8;

/**
 * Files a tank under the first letters of its digest, so the same tank always gets the same code. If another
 * tank already has those letters, the code gets one letter longer.
 */
export const create = internalMutation({
  args: { tank: v.string(), digest: v.string() },
  returns: v.string(),
  handler: async (ctx, { tank, digest }) => {
    for (let length = SHORTEST; length <= digest.length; length += 1) {
      const code = digest.slice(0, length);
      const taken = await ctx.db
        .query("shares")
        .withIndex("by_code", (q) => q.eq("code", code))
        .unique();
      if (taken?.tank === tank) return code;
      if (!taken) {
        await ctx.db.insert("shares", { code, tank });
        return code;
      }
    }
    throw new Error("Two different tanks have the same digest");
  },
});

/** The long code behind a short one. */
export const read = internalQuery({
  args: { code: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { code }) => {
    const row = await ctx.db
      .query("shares")
      .withIndex("by_code", (q) => q.eq("code", code))
      .unique();
    return row?.tank ?? null;
  },
});

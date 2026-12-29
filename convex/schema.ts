import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  /** How often something was used, per client and for everyone together. Rows are cleared after a day. */
  usage: defineTable({
    /** "ask:<client>" or "ask:everyone". */
    key: v.string(),
    startedAt: v.number(),
    count: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_startedAt", ["startedAt"]),

  /** Tanks behind short codes. A row never changes. */
  shares: defineTable({
    code: v.string(),
    /** The long code from src/domain/share.ts. */
    tank: v.string(),
  }).index("by_code", ["code"]),
});

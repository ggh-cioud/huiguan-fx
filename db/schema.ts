import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// One USD snapshot per provider scope and endpoint. No visitor data or credentials.
export const fxSnapshots = sqliteTable("fx_snapshots", {
  cacheKey: text("cache_key").primaryKey(),
  payload: text("payload"),
  expiresAt: integer("expires_at").notNull().default(0),
  leaseId: text("lease_id"),
  leaseUntil: integer("lease_until").notNull().default(0),
  failure: text("failure"),
  retryAt: integer("retry_at").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
});

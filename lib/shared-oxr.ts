import { HOUR_MS } from "./fx";
import {
  credentialScope, OxrError, providerError, requestHourlyRates, requireAppId,
  validHourly, type HourlyRates, type HourlySource,
} from "./oxr";

const DAY = 24 * HOUR_MS;
const LEASE = 20_000; // The upstream request itself times out after 15 seconds.
const COOLDOWN = 300_000;
const MAX_WAIT = 17_000;
const FETCH_BUDGET = 17_000; // 15s provider timeout plus time to commit.

type Options = {
  appId: () => string;
  now?: () => number;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  waitUntil?: (task: Promise<unknown>) => void;
};
type Row = {
  payload: string | null;
  expires_at: number;
  lease_until: number;
  retry_at: number;
  failure: string | null;
  attempts: number;
};

const unavailable = () => new OxrError("汇率服务暂时不可用，请稍后重试。", 503, "storage");

function validSnapshot(row: Row, path: string, ttl: number, now: number): HourlyRates | undefined {
  if (!row.payload || row.expires_at <= now) return;
  try {
    const data: unknown = JSON.parse(row.payload);
    if (!validHourly(data, now)) return;
    const fetched = Date.parse(data.fetchedAt);
    if (!Number.isFinite(fetched) || fetched > now + 300000 || fetched + ttl !== row.expires_at ||
      Date.parse(data.nextUpdateAt) !== row.expires_at) return;
    if (path.startsWith("historical/") && new Date(data.timestamp * 1000).toISOString().slice(0, 10) !== path.slice(11, 21)) return;
    return data;
  } catch { return; }
}

// These retries only replay a read or an idempotent, lease-fenced write.
// Never retry a metered provider fetch because a D1 response was lost.
async function databaseCall<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch {
    await new Promise(resolve => setTimeout(resolve, 60));
    try { return await operation(); }
    catch {
      console.error("fx: D1 operation failed");
      throw unavailable();
    }
  }
}

// Construct one adapter per Worker request. Only D1 rows cross request boundaries.
// Default D1 reads go to the primary so contenders observe the same lease.
export function createSharedHourlySource(database: D1Database | undefined, options: Options): HourlySource {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const fetcher = options.fetcher ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const appId = () => options.appId().trim();

  async function load(path: string, ttl: number): Promise<HourlyRates> {
    const id = appId();
    requireAppId(id);
    if (!database) throw unavailable();
    const db = database;
    const key = (await credentialScope(id)) + ":" + path;
    const start = now();
    const read = () => databaseCall(() => db.prepare(
      "SELECT payload, expires_at, lease_until, retry_at, failure, attempts FROM fx_snapshots WHERE cache_key = ?"
    ).bind(key).first<Row>());

    async function refresh(lease: string): Promise<HourlyRates | undefined> {
      let data: HourlyRates;
      try {
        data = await requestHourlyRates(path, ttl, id, fetcher, now);
      } catch (error) {
        const failure = error instanceof OxrError ? error : providerError("network");
        const retryAt = now() + COOLDOWN;
        const result = await databaseCall(() => db.prepare(
          "UPDATE fx_snapshots SET failure = ?, retry_at = ?, lease_id = NULL, lease_until = 0 " +
          "WHERE cache_key = ? AND lease_id = ?"
        ).bind(failure.code, retryAt, key, lease).run());
        if (result.meta.changes === 1) throw failure;
        return; // A newer owner may already have published a successful snapshot.
      }
      const saved = await databaseCall(() => db.prepare(
        "UPDATE fx_snapshots SET payload = ?, expires_at = ?, failure = NULL, retry_at = 0, lease_id = NULL, lease_until = 0 " +
        "WHERE cache_key = ? AND lease_id = ?"
      ).bind(JSON.stringify(data), Date.parse(data.nextUpdateAt), key, lease).run());
      if (saved.meta.changes !== 1) return;
      if (path.startsWith("historical/")) {
        // Only the daily winner performs housekeeping. A cleanup failure cannot discard good data.
        const cutoff = now() - DAY;
        const cleanup = db.prepare("DELETE FROM fx_snapshots WHERE expires_at < ? AND lease_until < ? AND retry_at < ?")
          .bind(cutoff, cutoff, cutoff).run().catch(() => console.warn("fx: cache cleanup deferred"));
        if (options.waitUntil) options.waitUntil(cleanup);
        else await cleanup;
      }
      return data;
    }

    // Claim with one SQL statement. The WHERE predicates are evaluated after
    // any earlier writer has committed, including the first insert into an empty DB.
    async function acquire(when: number) {
      const lease = crypto.randomUUID();
      const claim = await databaseCall(() => db.prepare(
        "INSERT INTO fx_snapshots (cache_key, lease_id, lease_until, attempts) VALUES (?, ?, ?, 1) " +
        "ON CONFLICT(cache_key) DO UPDATE SET lease_id = excluded.lease_id, lease_until = excluded.lease_until, " +
        "attempts = fx_snapshots.attempts + CASE WHEN fx_snapshots.lease_id = excluded.lease_id THEN 0 ELSE 1 END " +
        "WHERE (expires_at <= ? AND retry_at <= ? AND lease_until <= ?) OR fx_snapshots.lease_id = excluded.lease_id"
      ).bind(key, lease, when + LEASE, when, when, when).run());
      if (claim.meta.changes !== 1) return;
      // D1 may have committed long before its acknowledgement arrives. Never
      // start a paid fetch on an expired or nearly expired lease.
      const received = now();
      if (received >= when + LEASE) return;
      if (received + FETCH_BUDGET > when + LEASE) {
        const renewed = await databaseCall(() => db.prepare(
          "UPDATE fx_snapshots SET lease_until = ? WHERE cache_key = ? AND lease_id = ? AND lease_until > ?"
        ).bind(received + LEASE, key, lease, received).run());
        if (renewed.meta.changes !== 1) return;
        if (now() + FETCH_BUDGET > received + LEASE) {
          await databaseCall(() => db.prepare(
            "UPDATE fx_snapshots SET lease_id = NULL, lease_until = 0 WHERE cache_key = ? AND lease_id = ?"
          ).bind(key, lease).run());
          return;
        }
      }
      return refresh(lease);
    }

    for (let poll = 0; poll <= 22; poll++) {
      const row = await read();
      const time = now();
      if (row) {
        const data = validSnapshot(row, path, ttl, time);
        if (data) return data;
        if (row.retry_at > time) throw providerError(row.failure ?? "network");
      }
      const remaining = MAX_WAIT - (time - start);
      if (remaining <= 0) break;
      if (row && row.lease_until > time) {
        const delay = Math.min(100 * (2 ** poll), 1_000) + Math.floor(Math.random() * 50);
        await sleep(Math.min(remaining, row.lease_until - time, delay));
        continue;
      }
      if (row && row.expires_at > time) {
        // Invalidate a malformed record only if no owner changed it since the read.
        await databaseCall(() => db.prepare(
          "UPDATE fx_snapshots SET expires_at = 0, payload = NULL " +
          "WHERE cache_key = ? AND attempts = ? AND expires_at = ? AND lease_until <= ?"
        ).bind(key, row.attempts, row.expires_at, time).run());
      }
      const task = acquire(now());
      // Keep the winning refresh alive if its initiating tab is closed.
      options.waitUntil?.(task.catch(() => undefined));
      const result = await task;
      if (result) return result;
    }
    throw unavailable();
  }

  return {
    configured: () => appId().length > 0,
    latest: () => load("latest.json", HOUR_MS),
    previousDay: timestamp => load("historical/" + new Date(timestamp * 1000 - DAY).toISOString().slice(0, 10) + ".json", 2 * DAY),
  };
}

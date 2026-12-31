// Run after a production build. --baseline reads an optional pre-D1 copy at
// outputs/worker-cache-baseline and reports observations instead of requiring D1.
import assert from "node:assert/strict";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Miniflare, Response } from "miniflare";

const baseline = process.argv.includes("--baseline");
const root = path.resolve(baseline ? "outputs/worker-cache-baseline" : "dist/server");
const config = JSON.parse(await readFile(path.join(root, "wrangler.json"), "utf8"));
if (!baseline) assert.ok(config.d1_databases.some(d => d.binding === "DB"), "Build with the DB binding first");
const main = path.normalize(config.main);
const files = (await readdir(root, { recursive: true })).map(name => path.normalize(name)).filter(name =>
  name.endsWith(".js") && !name.split(path.sep).some(part => part.startsWith(".")));
assert.ok(files.includes(main), "Missing compiled entry point");
const modules = [main, ...files.filter(name => name !== main)].map(name =>
  ({ type: "ESModule", path: path.join(root, name) }));

// Only explicit test bindings enter the Workers. Every upstream request is
// handled here, including unexpected destinations. Never forward a request.
const key = "1a".repeat(16);
const timestamp = Math.floor(Date.now() / 3600000) * 3600;
const day = n => new Date(timestamp * 1000 - n * 86400000).toISOString().slice(0, 10);
const previous = Date.parse(day(1) + "T23:59:59Z") / 1000;
const codes = ["USD", "CNY", "EUR", "JPY", "GBP"];
const totals = { latest: 0, previous: 0, history: 0, blocked: 0 };
let currentCny = 7;
let latestStarted, redirectCheck;
let redirectLatest = false;
async function upstream(request) {
  const url = new URL(request.url);
  const auth = request.headers.get("Authorization");
  if (url.origin === "https://openexchangerates.org" && auth === "Token " + key && !url.search) {
    const historical = url.pathname === "/api/historical/" + day(1) + ".json";
    if (historical || url.pathname === "/api/latest.json") {
      if (!historical && redirectLatest) {
        redirectCheck.sourceCalls++;
        return new Response(null, { status: 302, headers: { Location: "https://blocked.invalid/never" } });
      }
      totals[historical ? "previous" : "latest"]++;
      if (!historical) await latestStarted?.();
      // Keep the winning read pending while the other request contexts start.
      await delay(150);
      return Response.json({ base: "USD", timestamp: historical ? previous : timestamp,
        rates: { USD: 1, CNY: historical ? 6.5 : currentCny, EUR: .875, JPY: 150, GBP: .8 } });
    }
  }
  if (url.origin === "https://api.frankfurter.dev" && !auth && !url.href.includes(key)) {
    if (url.pathname === "/v2/currencies") {
      return Response.json(codes.map(code => ({ iso_code: code, name: code, symbol: code })));
    }
    if (url.pathname === "/v2/rates") {
      totals.history++;
      const base = url.searchParams.get("base");
      const requested = url.searchParams.get("quotes");
      if (!url.searchParams.has("from")) {
        // A direct quote may be rounded differently. The converter and
        // snapshot must both use the dashboard's destination-based table.
        if (base === "CNY" && !requested) {
          return Response.json([{ base, quote: "USD", date: day(1), rate: 1 / 6 }]);
        }
        if (base === "USD" && requested === "CNY") {
          return Response.json([{ base, quote: "CNY", date: day(1), rate: 5.9999 }]);
        }
      } else if (requested) {
        const quotes = requested.split(",");
        return Response.json(quotes.flatMap(quote => [2, 1].map(n => ({
          base, quote, date: day(n), rate: base === "USD" && quote === "CNY" ? 6 + n / 10 : 1
        }))));
      }
    }
  }
  totals.blocked++;
  return new Response("Unrecognised fixture request", { status: 400 });
}

const names = ["east", "west", "north"];
const dailyWorker = "daily-only";
const runtime = new Miniflare({
  host: "127.0.0.1", port: 0, cf: false, cachePersist: false, d1Persist: false,
  unsafeDevRegistryPath: "", telemetry: { enabled: false },
  workers: [...names, dailyWorker].map(name => ({
    name, modulesRoot: root, modules, compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags, outboundService: upstream,
    bindings: name === dailyWorker ? {} : { OPEN_EXCHANGE_RATES_APP_ID: key },
    d1Databases: baseline ? {} : { DB: "fixture-shared-fx" },
  })),
});

const routes = [
  "/api/rates?base=CNY&view=quotes", "/api/quote?from=USD&to=CNY",
  "/api/quote?from=CNY&to=USD", "/api/quote?from=CNY&to=CNY",
  "/api/rates?base=CNY", "/api/rates?base=USD", "/api/quote?from=EUR&to=CNY",
  "/api/history?from=USD&to=CNY&days=30",
];
const results = [];
async function verifyDailyMode(db) {
  const daily = await runtime.getWorker(dailyWorker);
  for (const route of [routes[0], routes[1]]) {
    const response = await daily.fetch("https://fixture.invalid" + route);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("X-Data-Frequency"), "daily");
    const data = await response.json();
    assert.equal(data.frequency, "daily");
    if (route === routes[0]) assert.equal(data.setupRequired, true);
    const quote = route === routes[0] ? data.quotes.find(q => q.code === "USD") : data;
    assert.equal(quote.rate, 6);
    assert.equal(quote.date, day(1));
  }
  assert.equal(totals.latest + totals.previous + totals.blocked, 0);
  assert.equal(await db.prepare("SELECT COUNT(*) AS total FROM fx_snapshots").first("total"), 0);
  console.log("Daily mode: 2 requests, no App ID, no hourly calls or D1 writes");
}
async function burst(workers, phase, before = { ...totals }) {
  const replies = await Promise.all(workers.flatMap(worker => routes.map(async (route, i) => {
    const response = await worker.fetch("https://fixture.invalid" + route);
    const body = await response.text();
    assert.ok(!body.includes(key), "Test credential in API response");
    if (!baseline && response.ok) {
      assert.equal(response.headers.get("X-Huiguan-Origin"), "huiguan-worker-v1");
      assert.equal(response.headers.get("X-Data-Frequency"), i === 7 ? "daily" : "hourly");
    }
    return { i, status: response.status, data: response.ok ? JSON.parse(body) : null };
  })));
  const ok = replies.filter(r => r.data);
  const hourly = ok.filter(row => row.i !== 7);
  const times = new Set(hourly.map(row => row.data.fetchedAt));
  const summary = {
    phase, requests: replies.length, ok: ok.length, errors502: replies.filter(r => r.status === 502).length,
    statuses: [...new Set(replies.map(r => r.status))], snapshots: times.size,
    latest: totals.latest - before.latest, previous: totals.previous - before.previous,
    frankfurter: totals.history - before.history,
  };
  results.push(summary);
  console.log(JSON.stringify(summary));
  if (!baseline) {
    assert.equal(ok.length, replies.length);
    assert.equal(times.size, 1, "All Worker instances must read one current snapshot");
    assert.equal(summary.latest, phase === "warm" ? 0 : 1);
    assert.equal(summary.previous, phase === "cold" ? 1 : 0);
  }
  for (const { i, data } of ok) {
    if (i === 7) {
      assert.equal(data.frequency, "daily");
      assert.deepEqual(data.points.map(p => p.rate), [6.2, 6.1]);
      continue;
    }
    assert.equal(data.frequency, "hourly");
    assert.equal(Date.parse(data.nextUpdateAt) - Date.parse(data.fetchedAt), 3600000);
    const quote = data.quotes?.find(q => q.code === (i === 5 ? "CNY" : "USD")) ?? data;
    const expected = [currentCny, currentCny, 1 / currentCny, 1, currentCny, 1 / currentCny, currentCny / .875][i];
    assert.equal(quote.rate, expected);
    assert.equal(quote.date, new Date(timestamp * 1000).toISOString());
    if (!baseline && (i === 4 || i === 5)) {
      assert.equal(quote.previousDate, new Date(previous * 1000).toISOString());
      assert.equal(data.historyAvailable, true);
    }
  }
  return [...times][0];
}
try {
  const workers = await Promise.all(names.map(name => runtime.getWorker(name)));
  const db = !baseline && await runtime.getD1Database("DB", names[0]);
  if (db) {
    for (const name of (await readdir("drizzle")).filter(n => n.endsWith(".sql")).sort()) {
      const sql = await readFile(path.join("drizzle", name), "utf8");
      for (const stmt of sql.split("--> statement-breakpoint").filter(s => s.trim())) {
        await db.prepare(stmt).run();
      }
    }
    await verifyDailyMode(db);
  }
  const cold = await burst(workers, "cold");
  const warm = await burst(workers, "warm");
  if (db) {
    assert.equal(warm, cold);
    const snapshots = async () => {
      const { results } = await db.prepare("SELECT * FROM fx_snapshots").all();
      assert.ok(!JSON.stringify(results).includes(key), "Test credential in D1");
      return results;
    };
    async function expireCurrent() {
      const active = (await snapshots()).filter(row => JSON.parse(row.payload).timestamp === timestamp);
      assert.equal(active.length, 1);
      // Expire only the latest row. The previous-day close must stay valid.
      const old = JSON.parse(active[0].payload);
      old.nextUpdateAt = new Date(Date.now() - 1000).toISOString();
      old.fetchedAt = new Date(Date.parse(old.nextUpdateAt) - 3600000).toISOString();
      await db.prepare("UPDATE fx_snapshots SET expires_at = ?, payload = ? WHERE cache_key = ?")
        .bind(Date.parse(old.nextUpdateAt), JSON.stringify(old), active[0].cache_key).run();
    }
    await expireCurrent();
    currentCny = 7.25;
    assert.notEqual(await burst(workers, "expired"), cold);
    await expireCurrent();

    // Cancel a leader once its provider request has begun. Its lease should
    // still be fulfilled and reused by waiters, even on other Worker instances.
    const before = { ...totals };
    const start = Promise.withResolvers();
    const release = Promise.withResolvers();
    const address = await runtime.ready;
    assert.equal(address.hostname, "127.0.0.1");
    const controller = new AbortController();
    latestStarted = () => { start.resolve(true); return release.promise; };
    const leader = fetch(new URL(routes[1], address), {
      signal: controller.signal, redirect: "error",
    }).then(() => "finished", error => error.name);
    try {
      assert.ok(await Promise.race([start.promise, delay(5000, false, { ref: false })]), "Leader did not fetch");
      controller.abort();
      assert.equal(await leader, "AbortError");
    } finally {
      latestStarted = undefined;
      controller.abort();
      release.resolve();
    }
    await burst(workers, "cancelled-leader", before);
    const saved = await snapshots();
    assert.equal(saved.filter(row => row.lease_id !== null).length, 0);
    assert.equal(saved.find(row => JSON.parse(row.payload).timestamp === timestamp).attempts, 3);

    // The error path is separate from the four successful concurrency rounds.
    // Inject a redirect at OXR. A second Worker must honour the shared cooldown.
    await expireCurrent();
    redirectCheck = { injected: 302, sourceCalls: 0, errorResponses: [] };
    redirectLatest = true;
    for (const [index, route] of [routes[1], routes[0]].entries()) {
      const response = await workers[index].fetch("https://fixture.invalid" + route);
      const text = await response.text();
      assert.ok(!text.includes(key));
      assert.ok([502, 503].includes(response.status), "Redirect must not produce a quote");
      assert.equal(typeof JSON.parse(text).error, "string");
      redirectCheck.errorResponses.push(response.status);
    }
    assert.equal(redirectCheck.sourceCalls, 1, "Redirect failures must not cause another provider request");
    const failure = (await snapshots()).find(row => row.failure !== null);
    assert.ok(failure && failure.retry_at > Date.now() && failure.lease_id === null);
    console.log("Redirect blocked as expected:", JSON.stringify(redirectCheck));
  }
  assert.equal(totals.blocked, 0);
  await mkdir("outputs", { recursive: true });
  const report = { checkedAt: new Date().toISOString(), fixtureOnly: true, baseline, workers: names.length, dailyModeVerified: !baseline, results, totals, redirectCheck };
  await writeFile("outputs/worker-cache-" + (baseline ? "before" : "verification") + ".json", JSON.stringify(report, null, 2));
} finally {
  await runtime.dispose();
}

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

// Exercise the real migrations and conditional SQL, never a live database or API.
const output = path.resolve('outputs/shared-hourly-modules');
await fs.mkdir(output, { recursive: true });
for (const name of ['fx', 'oxr', 'shared-oxr']) {
  const source = await fs.readFile('lib/' + name + '.ts', 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  await fs.writeFile(path.join(output, name + '.mjs'),
    outputText.replace(/from ["']\.\/([\w-]+)["']/g, 'from "./$1.mjs"'));
}

const migrations = [];
for (const file of (await fs.readdir('drizzle')).filter(f => f.endsWith('.sql')).sort()) {
  migrations.push(await fs.readFile(path.join('drizzle', file), 'utf8'));
}
assert.ok(migrations.length > 0, 'D1 migration missing');
let unexpectedFetches = 0;
globalThis.fetch = async () => { unexpectedFetches++; throw new Error('Offline test'); };

// A fresh wrapper per request. The sole shared state is the SQLite database.
function d1(sqlite, afterWrite) {
  return {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...args) {
          return {
            async first(column) {
              const row = statement.get(...args);
              return column ? row?.[column] ?? null : row ?? null;
            },
            async run() {
              const changes = Number(statement.run(...args).changes);
              await afterWrite?.(sql, changes);
              return { success: true, meta: { changes } };
            },
          };
        },
      };
    },
  };
}

const workers = await Promise.all(Array.from({ length: 24 }, async (_, index) => {
  const url = pathToFileURL(path.join(output, 'shared-oxr.mjs'));
  url.searchParams.set('worker', index);
  return (await import(url)).createSharedHourlySource;
}));
const start = Date.parse('2026-09-10T10:12:00Z');
const hour = 3600000;
const fakeId = 'a'.repeat(32), otherId = 'b'.repeat(32);
const checks = [];
function quote(price, ms = start) {
  return Response.json({ timestamp: Math.floor(ms / 1000), base: 'USD', rates: { USD: 1, CNY: price, EUR: .875 } });
}
async function check(label, test) {
  const sqlite = new DatabaseSync(':memory:');
  const background = [];
  try {
    for (const sql of migrations) sqlite.exec(sql);
    let worker = 0;
    const ctx = {
      time: start,
      sqlite,
      calls: [],
      rows: () => sqlite.prepare('SELECT * FROM fx_snapshots').all(),
      source(respond, id = fakeId, db = d1(sqlite)) {
        const factory = workers[worker++ % workers.length];
        return factory(db, {
          appId: () => id, now: () => ctx.time,
          waitUntil(task) { background.push(task); },
          sleep: () => delay(2),
          fetcher(url, options) {
            ctx.calls.push(String(url));
            assert.equal(new Headers(options.headers).get('authorization'), 'Token ' + id);
            assert.ok(!String(url).includes(id));
            return respond(new URL(url).pathname);
          },
        });
      },
    };
    await test(ctx, background);
    const persisted = JSON.stringify(ctx.rows());
    for (const id of [fakeId, otherId]) assert.ok(!persisted.includes(id), 'Unredacted fixture App ID in D1');
    assert.equal(unexpectedFetches, 0);
    checks.push(label);
  } finally {
    await Promise.allSettled(background);
    sqlite.close();
  }
}

await check('24 workers share one fetch on a cold start and one more at the exact hourly boundary', async (ctx, tasks) => {
  const wave = () => Promise.all(workers.map(() => ctx.source(async () => {
    await delay(8);
    return quote(ctx.time === start ? 7 : 8, ctx.time);
  }).latest()));
  const first = await wave();
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.calls[0], 'https://openexchangerates.org/api/latest.json');
  assert.ok(tasks.length > 0, 'The refresh should outlive a disconnected client');
  assert.equal(first[0].rates.CNY, 7);
  assert.equal(Date.parse(first[0].nextUpdateAt), start + hour);
  for (const value of first) assert.deepEqual(value, first[0]);
  ctx.time += hour - 1;
  assert.deepEqual(await ctx.source(() => quote(9)).latest(), first[0]);
  assert.equal(ctx.calls.length, 1);
  ctx.time++;
  const second = await wave();
  assert.equal(ctx.calls.length, 2);
  for (const value of second) assert.deepEqual(value, second[0]);
  assert.equal(second[0].rates.CNY, 8);
  assert.equal(Date.parse(second[0].fetchedAt), start + hour);
  assert.equal(ctx.rows().length, 1);
  assert.equal(ctx.rows()[0].expires_at, start + 2 * hour);
});

await check('A whole prior UTC close is independent of the current quote and requested once per date', async ctx => {
  const feed = async endpoint => {
    await delay(6);
    if (endpoint === '/api/latest.json') return quote(7, ctx.time);
    const day = endpoint.match(/^\/api\/historical\/(\d{4}-\d{2}-\d{2})\.json$/)[1];
    return quote(6, Date.parse(day + 'T23:59:59Z'));
  };
  const current = ctx.source(feed).latest();
  const prior = await Promise.all(workers.map(() => ctx.source(feed).previousDay(start / 1000)));
  for (const value of prior) assert.deepEqual(value, prior[0]);
  assert.equal(prior[0].timestamp, Date.parse('2026-09-09T23:59:59Z') / 1000);
  assert.equal((await current).rates.CNY, 7);
  ctx.time += hour;
  assert.deepEqual(await ctx.source(feed).previousDay(ctx.time / 1000), prior[0]);
  assert.equal(ctx.calls.length, 2);
  ctx.time = Date.parse('2026-09-11T00:02:00Z');
  const next = await ctx.source(feed).previousDay(ctx.time / 1000);
  assert.equal(next.timestamp, Date.parse('2026-09-10T23:59:59Z') / 1000);
  assert.equal(ctx.calls.length, 3);
});

await check('App IDs use distinct snapshots and stay out of persisted and returned data', async ctx => {
  const one = await ctx.source(() => quote(7)).latest();
  const two = await ctx.source(() => quote(8), otherId).latest();
  assert.equal(one.rates.CNY, 7);
  assert.equal(two.rates.CNY, 8);
  assert.deepEqual(await ctx.source(() => quote(9)).latest(), one);
  assert.equal(ctx.calls.length, 2);
  for (const id of [fakeId, otherId]) assert.ok(!JSON.stringify([one, two]).includes(id));
});

await check('A wrong-date close shares one cooldown without blocking current rates or another App ID', async ctx => {
  const close = (id, response) => ctx.source(response, id).previousDay(start / 1000);
  const wrongDay = () => quote(6, start);
  const failures = await Promise.allSettled(workers.map(() => close(fakeId, wrongDay)));
  for (const failure of failures) {
    assert.equal(failure.status, 'rejected');
    assert.equal(failure.reason.code, 'date');
  }
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.rows()[0].payload, null);
  const correct = () => quote(6, Date.parse('2026-09-09T23:59:59Z'));
  assert.equal((await ctx.source(() => quote(7)).latest()).rates.CNY, 7);
  assert.equal((await close(otherId, correct)).rates.CNY, 6);
  await assert.rejects(close(fakeId, correct), { code: 'date' });
  assert.equal(ctx.calls.length, 3);
  ctx.time += 300000;
  assert.equal((await close(fakeId, correct)).rates.CNY, 6);
  assert.equal(ctx.calls.length, 4);
  assert.ok(ctx.rows().every(row => row.failure === null && row.retry_at === 0));
});

for (const [phase, pattern] of [
  ['acquisition', /^INSERT INTO fx_snapshots/i],
  ['publication', /^UPDATE fx_snapshots SET payload =/i],
]) {
  await check('A lost D1 ' + phase + ' response does not strand a lease or repeat the metered request', async ctx => {
    let lost = false;
    const db = d1(ctx.sqlite, (sql, changes) => {
      if (!lost && changes === 1 && pattern.test(sql.trim())) {
        lost = true;
        throw new Error('D1 response lost after commit');
      }
    });
    const data = await ctx.source(() => quote(7), fakeId, db).latest();
    assert.ok(lost, 'Fixture did not intercept the intended statement');
    assert.equal(data.rates.CNY, 7);
    assert.deepEqual(await ctx.source(() => quote(8)).latest(), data);
    assert.equal(ctx.calls.length, 1);
    assert.equal(ctx.rows()[0].attempts, 1);
    assert.equal(ctx.rows()[0].lease_id, null);
  });
}

await check('A claim acknowledged after takeover reuses the winner without calling upstream again', async ctx => {
  let winner;
  const delayed = d1(ctx.sqlite, async (sql, changes) => {
    if (changes !== 1 || !/^INSERT INTO fx_snapshots/i.test(sql.trim()) || winner) return;
    // The first INSERT committed, but its original caller has yet to receive the reply.
    ctx.time += 20001;
    winner = await ctx.source(() => quote(8, ctx.time)).latest();
  });
  const result = await ctx.source(() => quote(7, ctx.time), fakeId, delayed).latest();
  assert.equal(winner?.rates.CNY, 8);
  assert.deepEqual(result, winner);
  assert.equal(ctx.calls.length, 1, 'A superseded lease must not spend an upstream request');
});

await check('A claim acknowledged six seconds late retains at least 17 seconds before fetching', async ctx => {
  let delayedOnce = false, remainingAtFetch;
  const delayed = d1(ctx.sqlite, (sql, changes) => {
    if (!delayedOnce && changes === 1 && /^INSERT INTO fx_snapshots/i.test(sql.trim())) {
      delayedOnce = true;
      ctx.time += 6000;
    }
  });
  const result = await ctx.source(() => {
    remainingAtFetch = ctx.rows()[0].lease_until - ctx.time;
    return quote(7, ctx.time);
  }, fakeId, delayed).latest();
  assert.ok(delayedOnce);
  assert.equal(result.rates.CNY, 7);
  assert.equal(ctx.calls.length, 1);
  assert.ok(remainingAtFetch >= 17000, 'Remaining lease at fetch: ' + remainingAtFetch + ' ms');
});

await check('Concurrent reads repair a corrupted unexpired record with one fetch', async ctx => {
  await ctx.source(() => quote(7)).latest();
  ctx.sqlite.exec("UPDATE fx_snapshots SET payload = 'not-json'");
  const reads = await Promise.all(workers.map(() => ctx.source(() => quote(8)).latest()));
  assert.ok(reads.every(value => value.rates.CNY === 8));
  assert.equal(ctx.calls.length, 2);
  assert.equal(ctx.rows()[0].attempts, 2);
});

for (const [reason, fail, code] of [
  ['redirect', () => new Response(null, { status: 302, headers: { Location: 'https://fixture.invalid/' } }), 'network'],
  ['401', () => new Response(fakeId, { status: 401 }), 'auth'],
  ['429', () => new Response(fakeId, { status: 429 }), 'limit'],
  ['connection failure', () => { throw new Error(fakeId); }, 'network'],
  ['invalid rate', () => quote(0), 'format'],
]) {
  await check(reason + ' triggers a shared cooldown and permits recovery at 300 seconds', async ctx => {
    const results = await Promise.allSettled(workers.map(() => ctx.source(fail).latest()));
    for (const result of results) {
      assert.equal(result.status, 'rejected');
      assert.equal(result.reason.code, code);
      assert.ok(!String(result.reason).includes(fakeId));
    }
    assert.equal(ctx.calls.length, 1);
    assert.equal(ctx.rows()[0].retry_at, start + 300000);
    ctx.time += 299999;
    await assert.rejects(() => ctx.source(() => quote(7)).latest());
    assert.equal(ctx.calls.length, 1);
    ctx.time++;
    assert.equal((await ctx.source(() => quote(8)).latest()).rates.CNY, 8);
    assert.equal(ctx.calls.length, 2);
  });
}

await check('An unavailable database never turns a burst of cache misses into direct upstream requests', async ctx => {
  const outage = { prepare() { throw new Error(fakeId); } };
  const original = console.error, logs = [];
  try {
    console.error = (...args) => logs.push(args.join(' '));
    const results = await Promise.allSettled(workers.map(() => ctx.source(() => quote(7), fakeId, outage).latest()));
    assert.ok(results.every(result => result.status === 'rejected' && result.reason.status === 503));
    assert.equal(ctx.calls.length, 0);
    assert.ok(!logs.join(' ').includes(fakeId));
  } finally { console.error = original; }
});

await check('An abandoned 20-second refresh lease is recoverable and late writes cannot replace the winner', async ctx => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const original = ctx.source(async () => {
    entered.resolve();
    await release.promise;
    return quote(7, start);
  }).latest();
  try {
    await Promise.race([entered.promise, original.then(() => assert.fail('Refresh skipped'))]);
    assert.equal(ctx.rows()[0].lease_until, start + 20000);
    ctx.time += 20001;
    const winner = await ctx.source(() => quote(8, ctx.time)).latest();
    assert.equal(winner.rates.CNY, 8);
    release.resolve();
    assert.deepEqual(await original, winner);
    assert.deepEqual(await ctx.source(() => quote(9)).latest(), winner);
    assert.equal(ctx.calls.length, 2);
    assert.equal(JSON.parse(ctx.rows()[0].payload).rates.CNY, 8);
  } finally {
    release.resolve();
    await Promise.allSettled([original]);
  }
});

const report = { checkedAt: new Date().toISOString(), fixtureOnly: true, workers: workers.length, passed: checks.length, checks };
await fs.writeFile('outputs/shared-hourly-verification.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

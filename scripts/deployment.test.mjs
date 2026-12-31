import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { readDeployment, verifyBindings } from "./deployment.mjs";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "huiguan-config-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "cloudflare.local.json");
  return { file, save: value => writeFileSync(file, JSON.stringify(value)) };
}

test("a fresh clone builds locally but cannot publish with a missing or placeholder ID", t => {
  const { file, save } = fixture(t);
  const local = readDeployment(file);
  assert.equal(local.customHostname, undefined);
  assert.throws(() => readDeployment(file, true), /databaseId/);
  save(JSON.parse(readFileSync("cloudflare.example.json", "utf8")));
  assert.throws(() => readDeployment(file, true), /UUID/);
  save({ databaseId: local.databaseId });
  assert.throws(() => readDeployment(file, true), /UUID/);
});

test("deployment options never accept credential fields, wildcards or URLs", t => {
  const { file, save } = fixture(t);
  for (const entry of [{ customHostname: "*.example.com" }, { customHostname: "https://fx.example.com" },
    { customHostname: "example.com/path" }, { databaseName: "../db" }, { workerName: "--help" },
    { OPEN_EXCHANGE_RATES_APP_ID: "dummy" }, { vars: {} }]) {
    save({ databaseId: randomUUID(), ...entry });
    assert.throws(() => readDeployment(file, true));
  }
});

test("changing the D1 binding or domain invalidates a previously built configuration", t => {
  const { file, save } = fixture(t);
  save({ databaseId: randomUUID(), workerName: "my-fx", databaseName: "fx-test", customHostname: "fx.example.com" });
  const target = readDeployment(file, true);
  const build = { name: "my-fx", d1_databases: [{ binding: "DB", database_name: "fx-test", database_id: target.databaseId }],
    routes: [{ pattern: "fx.example.com", custom_domain: true }] };
  verifyBindings(build, target);
  assert.throws(() => verifyBindings(build, { ...target, databaseId: randomUUID() }));
  assert.throws(() => verifyBindings(build, { ...target, customHostname: undefined }));
  assert.throws(() => verifyBindings({ ...build, routes: [] }, target));
  assert.throws(() => verifyBindings({ ...build, name: "stale" }, target));
});

test("repeated local initialization preserves cached snapshots", () => {
  const sql = readFileSync("drizzle/0000_ancient_satana.sql", "utf8");
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(sql);
    db.exec("INSERT INTO fx_snapshots (cache_key, attempts) VALUES ('saved', 7)");
    db.exec(sql);
    assert.equal(db.prepare("SELECT attempts FROM fx_snapshots WHERE cache_key = 'saved'").get().attempts, 7);
  } finally {
    db.close();
  }
});

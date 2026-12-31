import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

// Load the same two modules used by the browser without writing test artifacts.
async function compile(name, dependency = "") {
  const source = await readFile(`lib/${name}.ts`, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  const code = outputText.replace('from "./fx"', () => `from "${dependency}"`);
  return "data:text/javascript;base64," + Buffer.from(code).toString("base64");
}
const cards = await import(await compile("quote-cards", await compile("fx")));
const { appendCards, defaultCards, findCards, moveCard, restoreCards, visibleCards } = cards;
const currencies = ["CAD", "JPY", "CNY", "GBP", "EUR", "USD", "HKD", "AUD", "SGD", "KRW"]
  .map(code => ({ code, name: code, englishName: code }));

test("automatic cards follow the base, use common order and fill sparse markets", () => {
  assert.deepEqual(defaultCards("CNY", []), ["USD", "EUR", "JPY", "GBP"]);
  assert.deepEqual(visibleCards(null, "USD", currencies), ["EUR", "JPY", "GBP", "HKD"]);
  assert.deepEqual(defaultCards("CNY", [{ code: "TWD" }, { code: "USD" }, { code: "CNY" }]), ["USD", "TWD"]);
});

test("storage validation discards invalid codes and duplicates, and enforces eight slots", () => {
  for (const invalid of [false, null, "USD", {}, [], [1, {}, "<x>", "usd", "USD\n", " USD", "USDX"]]) {
    assert.equal(restoreCards(invalid), null);
  }
  assert.deepEqual(restoreCards(["EUR", "EUR", "bad", ["JPY"], "USD"]), ["EUR", "USD"]);
  assert.deepEqual(restoreCards(currencies.map(c => c.code)), currencies.slice(0, 8).map(c => c.code));
});

test("temporary base collisions and unavailable quotes preserve the original selection", () => {
  const saved = Object.freeze(["JPY", "USD", "HKD"]);
  const limited = currencies.filter(c => c.code !== "HKD");
  assert.deepEqual(visibleCards(saved, "USD", limited), ["JPY"]);
  assert.deepEqual(visibleCards(["USD"], "USD", currencies), defaultCards("USD", currencies));
  assert.deepEqual(visibleCards(["HKD"], "CNY", limited), defaultCards("CNY", limited));
  assert.deepEqual(visibleCards(saved, "CNY", currencies), ["JPY", "USD", "HKD"]);
});

test("watchlist import only appends available codes that fit, preserving hidden cards", () => {
  const saved = Object.freeze(["TWD", "CAD", "USD", "AUD", "EUR", "JPY"]);
  const favorites = Object.freeze(["CNY", "SGD", "XXX", "USD", "SGD", "KRW", "GBP"]);
  assert.deepEqual(appendCards(saved, favorites, "CNY", currencies), [...saved, "SGD", "KRW"]);
  assert.deepEqual(appendCards([], ["CNY", "XXX"], "CNY", currencies), []);
});

test("reordering works in both directions without changing the persisted order", () => {
  const saved = Object.freeze(["EUR", "USD", "JPY"]);
  const changed = moveCard(saved, 0, 2);
  assert.deepEqual(changed, ["USD", "JPY", "EUR"]);
  assert.deepEqual(moveCard(changed, 2, 0), saved);
  for (const invalid of [-1, NaN, 1.5, saved.length]) {
    assert.equal(moveCard(saved, 0, invalid), saved);
    assert.equal(moveCard(saved, invalid, 1), saved);
  }
});

test("card search supports Chinese, English and codes and excludes selected and base currencies", () => {
  const rows = [
    { code: "JPY", name: "日元", englishName: "Japanese Yen" },
    { code: "CNY", name: "人民币", englishName: "Chinese Yuan" },
    { code: "USD", name: "美元", englishName: "US Dollar" },
  ];
  for (const query of [" 元 ", " yen ", " jpY", "Japanese", ""]) {
    assert.deepEqual(findCards(rows, "CNY", ["USD"], query), [rows[0]]);
  }
  assert.deepEqual(findCards(rows, "CNY", ["USD"], "美元"), []);
});

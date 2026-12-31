import type { BrowserContext } from "@playwright/test";

// Deterministic test-only quotes. These fixtures are never imported by the app.
export async function mockMarket(context: BrowserContext, options: { holdDetails?: boolean; failDetails?: boolean; daily?: boolean } = {}) {
  const calls: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const values: Record<string, number> = { USD: 1, CNY: 7, EUR: .9, JPY: 150, GBP: .8 };
  const names: Record<string, [string, string]> = { USD: ["美元", "US Dollar"], CNY: ["人民币", "Chinese Yuan"], EUR: ["欧元", "Euro"], JPY: ["日元", "Japanese Yen"], GBP: ["英镑", "British Pound"] };
  const currencies = Object.keys(values).map(code => ({ code, name: names[code][0], englishName: names[code][1], symbol: code }));
  // Keep the quote dates stable across the fast and full responses, even at midnight.
  const now = Date.now();
  const day = (offset: number) => new Date(now - offset * 86400000).toISOString().slice(0, 10);
  const age = (a: string, b: string) => options.daily && [a, b].includes("EUR") ? 6 : 0;
  const fetchedAt = new Date(now).toISOString();
  const common = options.daily
    ? { fetchedAt, source: "Frankfurter · 央行综合参考汇率", frequency: "daily" }
    : { fetchedAt, nextUpdateAt: new Date(now + 3600000).toISOString(), source: "Open Exchange Rates · 小时参考汇率", frequency: "hourly" };
  await context.route("**/api/**", async route => {
    const url = new URL(route.request().url()); calls.push(url.pathname + url.search);
    const base = url.searchParams.get("base") || "CNY", from = url.searchParams.get("from") || "USD", to = url.searchParams.get("to") || "CNY";
    const points = (rate: number, offset: number) => [3, 2, 1].map((days, index) => ({ date: day(offset + days), rate: rate * (1 + index * .001) }));
    if (url.pathname === "/api/rates") {
      const details = url.searchParams.get("view") !== "quotes";
      if (details && options.holdDetails) await gate;
      if (details && options.failDetails) return route.fulfill({ status: 503, json: { error: "历史服务不可用" } });
      return route.fulfill({ json: { ...common, base, currencies, historyAvailable: details, setupRequired: !!options.daily,
        quotes: currencies.filter(c => c.code !== base).map(currency => {
          const rate = values[base] / values[currency.code], offset = age(currency.code, base);
          const date = options.daily ? day(offset) : fetchedAt;
          const previousDate = options.daily ? day(offset + 1) : new Date(now - 86400000).toISOString();
          return { ...currency, rate, date, previousDate: details ? previousDate : null,
            change: details ? .25 : null, points: details ? points(rate, offset) : [] };
        }) } });
    }
    if (url.pathname === "/api/quote") return route.fulfill({ json: { ...common, from, to, date: options.daily ? day(age(from, to)) : fetchedAt, rate: values[to] / values[from] } });
    if (url.pathname === "/api/history") return route.fulfill({ json: { from, to, days: Number(url.searchParams.get("days")), points: points(values[to] / values[from], age(from, to)), fetchedAt, source: "Frankfurter · 央行综合参考汇率", frequency: "daily" } });
    return route.fulfill({ status: 404, json: { error: "Unexpected test request" } });
  });
  return { calls, release, staleDate: day(6) };
}

# Huiguan FX · Currency dashboard

[Live demo](https://fx.radiance.cv/) · [中文](README.md) · [Cloudflare guide (Chinese)](docs/cloudflare.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/ggh-cioud/huiguan-fx/issues/new/choose)

[![Checks](https://github.com/ggh-cioud/huiguan-fx/actions/workflows/checks.yml/badge.svg)](https://github.com/ggh-cioud/huiguan-fx/actions/workflows/checks.yml)

Look up exchange rates, explore daily history and estimate how much a recipient will get after fees. No sign-in is required. **Run locally without an API key for daily reference rates**, or supply your own Open Exchange Rates App ID for hourly quotes. Select **EN** in the header to switch to English.

**v0.4.0** adds a customizable dashboard, currency-aware payment rounding, light and dark themes, and a bottom navigation bar on phones. Local previews and Cloudflare Workers share the same source, with D1 caching quotes across instances.

![Huiguan FX in light mode with currency cards, daily history and conversion](docs/desktop-v040.jpg)

<details>
<summary>Mobile preview</summary>

<img src="docs/mobile-v040.jpg" alt="Dark theme and mobile navigation" width="310">
<img src="docs/cards-v040.jpg" alt="Reordering home cards on a phone" width="310">

</details>

Screenshots show a local preview using the daily feed. Check each quote's timestamp, source and frequency in the dashboard.

## Personalize your dashboard

- **Home cards.** Open **Customize** beside the refresh button. Search by code, Chinese or English name, add currencies from your watchlist and choose one to eight cards. Drag rows or use the arrows to reorder. Save to apply, cancel to discard edits, or reset and save to restore the four defaults.
- **Missing rates.** A card that matches the base or has no current quote stays in your saved order and returns when available. If all cards are hidden, the dashboard shows temporary defaults. Editing cards leaves your watchlist unchanged.
- **Appearance.** Choose **Dark**, **Light** or **System** from the theme icon in the header. The first visit defaults to dark. Appearance and cards sync across same-origin tabs in your browser and stay out of shared links.
- **Mobile.** At widths up to 820 pixels, use the bottom bar for Home, Convert, Chart, Watchlist and Alerts. Tapping a home card jumps to its chart. Watchlist clears the list search while preserving the amount and shared query.

## Run locally

Use **Node.js 24** and npm to match CI. Installing dependencies and fetching real quotes both require network access. A local preview needs no Cloudflare account.

```sh
git clone https://github.com/ggh-cioud/huiguan-fx.git
cd huiguan-fx
npm run install:ci
npm run build
npm run start -- --port 5173
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/). The start script prepares local D1 storage. Keep the terminal open and press Ctrl+C to stop. On Windows you can also run `启动汇率网站.cmd` after installing and building. Stop the preview, rebuild and restart after source changes.

| Goal | Setup |
| --- | --- |
| Daily reference rates | Run the commands above. Frankfurter supplies current daily values and historical series. |
| Hourly quotes locally | Copy `.env.example` to `.env.local`, set `OPEN_EXCHANGE_RATES_APP_ID` to your own [App ID](https://openexchangerates.org/signup/free) and restart the preview. |
| Your own public deployment | Create your own D1 database, configure the Worker, initialize the remote schema and verify the deployment. Set cloud secrets separately. |

Keep `.env.local` and `cloudflare.local.json` private. Do not share Wrangler state, database exports, logs or build directories. If hourly authentication or quota checks fail, the dashboard reports the problem and keeps the selected provider.

## Deploy to Cloudflare

The [deployment guide](docs/cloudflare.md) covers account setup, D1 configuration, installation, verification and updates. For a new installation, sign in to Wrangler and create a D1 database in your own account. Copy `cloudflare.example.json` to `cloudflare.local.json` and fill in your Worker name, database name and database UUID. Leave the custom hostname unset until you are ready to route traffic. Rebuild after changing the configuration.

Run the checks below and review the deployment preview. Confirm the Worker and database belong to the intended account before making any remote changes. Use `npm run db:remote` to initialize a **new** remote database only. Follow the guide for an existing database. Run `npm run deploy` to build and publish the Worker. To enable hourly quotes, add `OPEN_EXCHANGE_RATES_APP_ID` as a Worker secret in your account. Verify the deployed site's frequency and quote time. The local environment file stays on your computer.

## Read the dashboard

- **Direction.** Each row gives the amount of the selected base currency per unit of the row currency. The default base is CNY, so the USD row reads `1 USD = x CNY`. For a common snapshot the cross rate is `rates[to] / rates[from]`. A currency converts to itself at 1.
- **Percentage change.** Hourly mode compares the [current quote](https://docs.openexchangerates.org/reference/latest-json) to the [previous UTC day’s close](https://docs.openexchangerates.org/reference/historical-json) from Open Exchange Rates. That boundary falls around 08:00 the following day in Beijing. Daily mode uses the previous published rate. The dashboard marks missing comparisons.
- **Charts.** The main chart and sparklines use [Frankfurter](https://frankfurter.dev/) daily observations. A sparkline covers several dates and may move in the opposite direction from today's percentage. Choose 7, 30, 90 or 365 days and inspect the chart or expand its data table. Some currencies lack history and weekend observations may be unchanged.
- **Time and availability.** Hourly quotes use Beijing time (UTC+8) on screen. Daily quotes retain the publication date. Current rates load first, followed by changes and trends. If history fails to load, current quotes remain visible. Browser-cached quotes retain the original timestamp and carry a status message.

## Convert, share and track rates

Use **I pay** to enter a gross payment or **I want to receive** to solve for the payment required for a target net amount. **Fees and spread** defaults to zero. The fixed fee uses the sending currency, including after a swap. Rates and spreads in these formulas are fractions, so 1% becomes 0.01.

```text
effective rate = reference rate × (1 − spread)
net received   = [gross payment × (1 − fee rate) − fixed fee] × effective rate
gross payment  = (target received / effective rate + fixed fee) / (1 − fee rate)
```

Inputs must be nonnegative and the fee percentage and spread must each be below 100%. No result is shown if the payment cannot cover the fees. Daily conversions prefer the same source row as the dashboard to avoid differences between independently rounded directions.

**I want to receive** rounds the payment up to the currency's smallest unit using decimal arithmetic. The converter then reapplies the fees and shows the projected receipt and any excess. At 7 CNY per USD with no fees, 1,428.57 USD would yield 9,999.99 CNY. For a 10,000 CNY target, the dashboard shows 1,428.58 USD and an estimated 10,000.06 CNY receipt. Currency digits come from `Intl.NumberFormat`. Actual rates, charges and rounding may vary by provider.

**Sharing.** Copy result includes fees and quote time. Share query creates a `#q=1&…` fragment with currencies, amount, fees, mode, base, time range and language. The recipient fetches new quotes. The link omits favorites, alerts, rate snapshots and secrets. Browsers do not send the fragment in HTTP requests, but **anyone with the link can read the amount and fees**. Link settings override saved preferences. Invalid fields fall back to defaults. You can copy text manually when clipboard access is unavailable. A loopback URL works only on the machine running the preview.

**Alerts.** An alert fires once when a rate reaches or crosses a threshold. Keep the page running and online. No background notification is sent when the page is closed. An alert may miss changes between checks. Invalid timestamps, hourly quotes over two hours old or more than five minutes ahead, and daily quotes over four days old cannot trigger alerts. Even with automatic fetching paused, the browser checks freshness locally every minute and when the tab becomes visible.

**Favorites and language.** Search by currency code or English or Chinese name. Sort, star currencies and navigate with a keyboard or on a narrow screen. The first visit defaults to Chinese. Language changes sync between same-origin tabs and preserve queries without fetching new quotes. Queries, favorites, alerts, refresh settings and the most recent quotes stay in your browser. Disabling browser storage limits persistence. There is no account sync.

**CSV.** Export CSV includes all rows matching your filters and sorting, including stale flags. The chart exports daily observations for its selected pair and period. Both exports use UTF-8 with a BOM, follow the selected language and preserve numeric precision, sources and timestamps. Hourly data uses UTC and daily data retains dates. The export escapes text that spreadsheet programs may interpret as formulas.

## Data flow and usage

```mermaid
flowchart LR
    UI["Browser · React"] --> API["Worker · Vinext / Vite"]
    API -->|Daily rates and history| F["Frankfurter"]
    API -->|Hourly quotes| D[("D1 · Shared snapshots")]
    API -->|After acquiring the refresh lease| O["Open Exchange Rates"]
```

With the same D1 database and App ID, lists, conversions, alerts and different base currencies reuse one USD snapshot. Current quotes are cached for 3,600 seconds from **fetch time**. The first request after expiry triggers a refresh. One Worker fetches while concurrent requests wait for the shared result. The previous UTC close is cached separately by date. A brief cooldown limits repeated requests after provider failures.

With automatic updates enabled, the page checks the server cache at the next scheduled check, when visible again or after reconnecting. There is no scheduled fetch when no one visits. One current fetch per hour and one previous-day fetch per day would use about 750 provider requests in 30 days or 775 in 31 days. Retries, cleared caches and independent databases can increase usage. Check your own plan.

Browsers with `document.modelContext` can also use `read_exchange_rates` and `convert_currency`. Both tools are optional.

## Development and verification

See the [v0.4.0 verification record](docs/verification-v0.4.0.md). In a Git clone, run `npm run check:public` after staging to check the Git index for private files and version mismatches.

Run these commands at the repository root after installing dependencies.

```sh
npm run check
npm run build
npm run test:worker
npm run test:browser:install
npm run test:browser
npm run preview:deploy
```

| Check | Coverage |
| --- | --- |
| `check` | Type checking and fixed examples for conversion, languages, CSV, sharing, cache boundaries, alerts and deployment settings. |
| `test:worker` | A built Worker with isolated D1 storage and simulated providers tests concurrent requests, expiry, cancellation and cooldowns. |
| `test:browser` | Playwright runs fixture-backed desktop and phone-sized Chromium sessions and manages the preview on port 5174. |
| `preview:deploy` | Wrangler checks the build and resource configuration in a dry run without publishing. |

Worker and browser tests require no App ID and use no provider quota. Reports and failure traces go into `outputs/`. If Microsoft Edge is installed, set `$env:PLAYWRIGHT_CHANNEL = 'msedge'` in PowerShell and skip the Chromium install. Simulations cannot confirm provider availability or continuous operation of a live deployment.

For live provider checks, start the local preview on port 5173 and run `./scripts/verify-api.ps1 -ExpectedFrequency daily` in PowerShell 7.5+. With your own App ID, use `-ExpectedFrequency hourly` and optionally run `node scripts/verify-secrets.mjs` to check for that key in build artifacts and selected responses. These checks require internet access and hourly mode may use provider quota.

| Source | Purpose |
| --- | --- |
| `app/dashboard.tsx`, `app/fx-components.tsx`, `app/rate-chart.tsx` | Dashboard, selectors and charts |
| `app/use-market.ts`, `app/rate-alerts.tsx` | Browser cache and local alerts |
| `app/language-provider.tsx`, `lib/i18n.ts` | Language preferences and localization |
| `app/converter.tsx`, `lib/conversion.ts`, `lib/query-state.ts` | Fees, reverse calculations and sharing |
| `lib/fx.ts`, `lib/fx-export.ts`, `lib/market-view.ts` | Rates, freshness, exports and filtering |
| `app/api/`, `lib/fx-server.ts` | Rates, conversion and history routes |
| `lib/worker-rates.ts`, `lib/shared-oxr.ts`, `lib/oxr.ts` | Request bindings, D1 cache and hourly provider |
| `scripts/deployment.mjs`, `scripts/worker-command.mjs` | Configuration validation, local startup, schema setup and deployment |
| `tests/browser/`, `scripts/` | Browser, rule and Worker regression checks |

## Roadmap and license

Planned areas include intraday history, multi-currency comparisons and historical conversion. See [contribution guidelines](CONTRIBUTING.md) and [security reporting](SECURITY.md) before opening an issue.

The code is [MIT licensed](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md), [Open Exchange Rates terms](https://openexchangerates.org/terms) and [Frankfurter documentation](https://frankfurter.dev/) for separate dependency and data conditions.

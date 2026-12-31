import { defineConfig } from "@playwright/test";

// Playwright probes the local server from the runner before opening a browser.
// Exempt only loopback in this test process, even when npm sets its own proxy list.
for (const key of ["NO_PROXY", "no_proxy", "npm_config_noproxy"]) {
  process.env[key] = [process.env[key], "127.0.0.1", "localhost"].filter(Boolean).join(",");
}

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Real clipboard tests share the OS clipboard, so run them serially.
  workers: 1,
  timeout: 30000,
  reporter: [["list"], ["html", { outputFolder: "outputs/playwright-report", open: "never" }]],
  outputDir: "outputs/playwright-results",
  use: { baseURL: "http://127.0.0.1:5174", channel: process.env.PLAYWRIGHT_CHANNEL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop-chromium", use: { browserName: "chromium", viewport: { width: 1280, height: 900 } } },
    { name: "mobile-chromium", use: { browserName: "chromium", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: "node --import ./scripts/worker-env.mjs node_modules/wrangler/bin/wrangler.js dev --config dist/server/wrangler.json --local --persist-to .wrangler/browser-tests --ip 127.0.0.1 --port 5174 --inspector-port 0",
    url: "http://127.0.0.1:5174",
    reuseExistingServer: false,
    timeout: 90000,
    env: { OPEN_EXCHANGE_RATES_APP_ID: "", CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false", NO_PROXY: "localhost,127.0.0.1" },
  },
});

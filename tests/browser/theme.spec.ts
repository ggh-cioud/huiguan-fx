import { expect, test, type Page } from "@playwright/test";
import { mockMarket } from "./market-fixture";
import { THEME_KEY } from "../../lib/theme";

async function selectTheme(page: Page, name: string) {
  await page.getByRole("button", { name: /^(切换主题|Switch theme)$/ }).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
}

test("manual palettes persist before hydration and leave data and conversion inputs untouched", async ({ page, context }) => {
  const market = await mockMarket(context);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".quote-card .sparkline").first()).toBeVisible();
  await expect(page.locator(".history-chart .recharts-area-curve")).toBeVisible();
  await page.locator("#convert-amount").fill("123");
  await expect(page.getByTestId("conversion-output")).toHaveText("861.00CNY");
  const calls = [...market.calls];
  const chart = page.locator(".history-chart .recharts-area-curve");
  const originalLine = await chart.evaluate(el => getComputedStyle(el).stroke);
  await selectTheme(page, "浅色");
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(root).toHaveCSS("color-scheme", "light");
  await expect(root).not.toHaveClass(/\bdark\b/);
  await expect(chart).not.toHaveCSS("stroke", originalLine);
  await expect(page.locator("#convert-amount")).toHaveValue("123");
  await expect(page.getByTestId("conversion-output")).toHaveText("861.00CNY");
  expect(market.calls).toEqual(calls);

  // Block hydration bundles. The head script alone should set the saved palette.
  const initial = await context.newPage();
  await initial.route("**/*", route => route.request().resourceType() === "script" ? route.abort() : route.fallback());
  await initial.goto("/");
  await expect(initial.locator("html")).toHaveAttribute("data-theme", "light");
  await initial.close();

  await page.reload();
  await expect(page.locator("#convert-amount")).toHaveValue("123");
  await page.getByRole("button", { name: "Switch to English" }).click();
  const button = page.getByRole("button", { name: "Switch theme" });
  await button.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await selectTheme(page, "Dark");
  await expect(root).toHaveAttribute("data-theme", "dark");
});

test("system appearance adapts per tab and a manual selection synchronizes across tabs", async ({ page, context }) => {
  await mockMarket(context);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator(".quote-card").first()).toContainText("7.0000");
  await selectTheme(page, "跟随系统");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  const second = await context.newPage();
  await second.emulateMedia({ colorScheme: "light" });
  await second.goto("/");
  await expect(second.locator(".quote-card").first()).toContainText("7.0000");
  await expect(second.locator("html")).toHaveAttribute("data-theme", "light");
  await selectTheme(second, "浅色");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await second.emulateMedia({ colorScheme: "dark" });
  await expect(second.locator("html")).toHaveAttribute("data-theme", "light");
  await second.evaluate(key => localStorage.removeItem(key), THEME_KEY);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("unavailable storage does not block changing the palette or using the dashboard", async ({ page, context }) => {
  await mockMarket(context);
  await context.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage unavailable"); } });
  });
  await page.goto("/");
  await expect(page.getByTestId("conversion-output")).toHaveText("7,000.00CNY");
  await selectTheme(page, "浅色");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.locator("#convert-amount").fill("2");
  await expect(page.getByTestId("conversion-output")).toHaveText("14.00CNY");
});

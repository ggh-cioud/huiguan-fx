import { test, expect } from "@playwright/test";
import { mockMarket } from "./market-fixture";

test("section navigation keeps a shared query, the entered amount and the visible watchlist", async ({ page, context, isMobile }) => {
  const market = await mockMarket(context);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fragment = "#q=1&amount=235&from=USD&to=CNY&lang=zh-CN";
  await page.goto("/" + fragment);
  const bar = page.getByRole("navigation", { name: "移动导航" });
  await expect(page.getByTestId("conversion-output")).toContainText("1,645.00");
  if (!isMobile) {
    await expect(bar).toHaveCount(0);
    await expect(page.getByRole("link", { name: "快捷换算" })).toBeVisible();
    await page.setViewportSize({ width: 768, height: 900 });
  }
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button")).toHaveCount(5);
  const initialQuotes = market.calls.filter(path => path.includes("view=quotes")).length;
  for (const [label, id] of [["换算", "converter"], ["走势", "history"], ["自选", "rates"]]) {
    const control = bar.getByRole("button", { name: label, exact: true });
    await control.click();
    await expect(control).toHaveAttribute("aria-current", "location");
    await expect(page.locator("#" + id + " .panel-heading")).toBeInViewport();
    expect(new URL(page.url()).hash).toBe(fragment);
    if (id === "converter") await page.locator("#convert-amount").fill("321");
  }
  await expect(page.getByRole("tab", { name: /我的自选/ })).toHaveAttribute("aria-selected", "true");
  await bar.getByRole("button", { name: /打开汇率提醒/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await bar.getByRole("button", { name: "首页" }).click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator("#convert-amount")).toHaveValue("321");
  await expect(page.getByTestId("conversion-output")).toContainText("2,247.00");
  expect(new URL(page.url()).hash).toBe(fragment);
  expect(market.calls.filter(path => path.includes("view=quotes"))).toHaveLength(initialQuotes);
});

test("navigation, editor and controls fit narrow screens and release the last row", async ({ page, context, isMobile }) => {
  await mockMarket(context);
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to English" }).click();
  const bar = page.getByRole("navigation", { name: "Mobile navigation" });
  for (const width of isMobile ? [320, 375, 390, 430] : [820, 821, 960, 1024, 1440]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(page.getByRole("button", { name: "Customize home cards" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width <= 820) {
      await expect(bar).toBeVisible();
      const dimensions = await bar.getByRole("button").evaluateAll(items =>
        items.map(item => [item.clientWidth, item.clientHeight]));
      expect(dimensions.every(([w,h]) => w >= 44 && h >= 44)).toBe(true);
    } else {
      await expect(bar).not.toBeVisible();
      await expect(page.getByRole("link", { name: "Convert", exact: true })).toBeVisible();
    }
  }
  await page.setViewportSize({ width: 360, height: 660 });
  await page.getByRole("button", { name: "Customize home cards" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  const end = await page.locator(".data-disclosure").boundingBox();
  const nav = await bar.boundingBox();
  expect(end!.y + end!.height).toBeLessThanOrEqual(nav!.y);
});

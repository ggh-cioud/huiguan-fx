import { test, expect, type Page } from "@playwright/test";
import { mockMarket } from "./market-fixture";

async function expectCards(page: Page, codes: string[]) {
  const cards = page.locator(".quote-grid .quote-card");
  await expect(cards).toHaveCount(codes.length);
  await expect(cards).toContainText(codes);
}

test("home cards reorder, cancel, persist and reset independently of the quote feed", async ({ page, context, isMobile }) => {
  const market = await mockMarket(context);
  await page.goto("/");
  const open = page.getByRole("button", { name: "自定义首页卡片" });
  const dialog = page.getByRole("dialog");
  await expect(open).toBeEnabled();
  await expectCards(page, ["USD", "EUR", "JPY", "GBP"]);
  const initialFetches = market.calls.filter(path => path.includes("view=quotes")).length;
  await open.click();
  const codes = dialog.locator(".cards-label b");
  await expect(codes).toHaveText(["USD", "EUR", "JPY", "GBP"]);
  await dialog.getByRole("button", { name: "移除 EUR" }).click();
  await dialog.getByRole("button", { name: "取消" }).click();
  await expectCards(page, ["USD", "EUR", "JPY", "GBP"]);
  await open.click();
  if (isMobile) {
    await dialog.getByRole("button", { name: "上移 EUR" }).click();
  } else {
    const rows = dialog.locator(".cards-item");
    await rows.nth(0).dragTo(rows.nth(1));
  }
  await expect(codes).toHaveText(["EUR", "USD", "JPY", "GBP"]);
  await dialog.getByRole("button", { name: "移除 USD" }).click();
  await dialog.getByRole("button", { name: "保存" }).click();
  await expectCards(page, ["EUR", "JPY", "GBP"]);
  expect(market.calls.filter(path => path.includes("view=quotes"))).toHaveLength(initialFetches);
  await page.reload();
  await expectCards(page, ["EUR", "JPY", "GBP"]);
  await open.click();
  await dialog.getByRole("button", { name: "恢复默认" }).click();
  await page.keyboard.press("Escape");
  await expectCards(page, ["EUR", "JPY", "GBP"]);
  await open.click();
  await dialog.getByRole("button", { name: "恢复默认" }).click();
  await dialog.getByRole("button", { name: "保存" }).click();
  await expectCards(page, ["USD", "EUR", "JPY", "GBP"]);
});

test("card search, minimum selection and watchlist import work in English on narrow screens", async ({ page, context }) => {
  await mockMarket(context);
  await page.goto("/#q=1&lang=en");
  await page.getByRole("button", { name: "Customize home cards" }).click();
  const dialog = page.getByRole("dialog");
  for (const code of ["GBP", "USD", "EUR", "JPY"]) {
    await dialog.getByRole("button", { name: "Remove " + code }).click();
  }
  await expect(dialog.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  const search = dialog.getByRole("searchbox");
  await search.fill("人民币");
  await expect(dialog.locator(".cards-option")).toHaveCount(0);
  await search.clear();
  await search.press("ArrowDown");
  await expect(dialog.getByRole("button", { name: "Add USD" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(dialog.getByRole("button", { name: "Add GBP" })).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowUp");
  await expect(search).toBeFocused();
  await search.fill("日元");
  await dialog.getByRole("button", { name: "Add JPY" }).click();
  await search.fill("Dollar");
  await search.press("Enter");
  await dialog.getByRole("button", { name: "Add watchlist" }).click();
  await expect(dialog.locator(".cards-label b")).toHaveText(["JPY", "USD", "EUR", "GBP"]);
  await expect(dialog.getByRole("button", { name: "Add watchlist" })).toBeDisabled();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expectCards(page, ["JPY", "USD", "EUR", "GBP"]);
});

test("hidden base and temporarily unavailable cards survive other edits", async ({ page, context }) => {
  await mockMarket(context);
  await context.addInitScript(() => {
    localStorage.setItem("huiguan.cards.v1", JSON.stringify(["USD", "HKD", "USD", "EUR", "JPY"]));
  });
  await page.goto("/");
  await expectCards(page, ["USD", "EUR", "JPY"]);
  await page.getByRole("button", { name: "基准货币", exact: true }).click();
  await page.getByRole("option", { name: /USD/ }).click();
  await expectCards(page, ["EUR", "JPY"]);
  await page.getByRole("button", { name: "自定义首页卡片" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("当前基准，暂时隐藏")).toBeVisible();
  await expect(dialog.getByText("暂无报价，暂时隐藏")).toBeVisible();
  await dialog.getByRole("button", { name: "移除 JPY" }).click();
  await dialog.getByRole("button", { name: "保存" }).click();
  await expectCards(page, ["EUR"]);
  await page.getByRole("button", { name: "基准货币", exact: true }).click();
  await page.getByRole("option", { name: /CNY/ }).click();
  await expectCards(page, ["USD", "EUR"]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("huiguan.cards.v1")!))).toEqual(["USD", "HKD", "EUR"]);
});

import { expect, test } from "@playwright/test";
import { mockMarket } from "./market-fixture";

test("target payments round up and the projected receipt matches the copied result", async ({ page, context }) => {
  await mockMarket(context);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "我希望到账", exact: true }).click();
  await page.getByLabel("目标到账金额 · CNY").fill("10000");
  const output = page.getByTestId("conversion-output");
  const details = page.locator(".conversion-breakdown");
  await expect(output).toHaveText("1,428.58USD");
  await expect(details).toContainText("10,000.06 CNY");
  await expect(details).toContainText("0.06 CNY");
  await expect(page.locator(".conversion-rounding")).toContainText("向上取整");
  await page.getByRole("button", { name: "Switch to English" }).click();
  await page.getByRole("button", { name: "Copy result", exact: true }).click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("Estimated payment 1,428.58 USD → Estimated received 10,000.06 CNY");
  expect(text).toContain("Target amount 10000 CNY");
  expect(text).toContain("Above target 0.06 CNY");
  expect(text).not.toMatch(/\p{Script=Han}/u);
  await page.getByLabel("Target amount · CNY").fill("7000");
  await expect(output).toHaveText("1,000.00USD");
  await expect(page.locator(".conversion-rounding")).toHaveCount(0);
  await expect(details).not.toContainText("Above target");
  await page.getByRole("button", { name: "I pay", exact: true }).click();
  await page.getByLabel("Payment amount · USD").fill("1428.58");
  await expect(output).toHaveText("10,000.06CNY");
  await expect(details).not.toContainText("Estimated received");
});

test("the yen uses whole units in both directions after loading a shared query", async ({ page, context }) => {
  await mockMarket(context);
  await page.goto("/#q=1&from=JPY&to=CNY&mode=receive&amount=1");
  const output = page.getByTestId("conversion-output");
  await expect(output).toHaveText("22JPY");
  await expect(page.locator(".conversion-breakdown")).toContainText("1.03 CNY");
  await expect(page.locator(".conversion-rounding")).toContainText("JPY");
  await page.goto("/#q=1&from=USD&to=JPY&mode=send&amount=100");
  await expect(output).toHaveText("15,000JPY");
  await expect(page.locator(".conversion-rounding")).toHaveCount(0);
});

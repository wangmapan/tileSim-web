import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function openOffline(page) {
  await page.route(/^https?:\/\/[^/]+\/api(?:\/|$)/, (route) => route.abort("connectionrefused"));
  await page.goto("/overview");
  await expect(page.locator(".appearance-toggle")).toBeVisible();
}

test("appearance follows the system until the keyboard toggle sets a local preference", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openOffline(page);
  const root = page.locator("html");
  const toggle = page.locator(".appearance-toggle");
  await expect(root).toHaveAttribute("data-appearance", "dark");
  await expect(toggle).toHaveAccessibleName("切换到浅色模式");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect((await new AxeBuilder({ page }).include(".appearance-toggle").analyze()).violations).toEqual([]);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-appearance", "light");
  await expect(toggle).toHaveAccessibleName("切换到深色模式");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect((await new AxeBuilder({ page }).include(".appearance-toggle").analyze()).violations).toEqual([]);
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(root).toHaveAttribute("data-appearance", "dark");
  await expect(toggle).toBeFocused();
  await page.reload();
  await expect(root).toHaveAttribute("data-appearance", "dark");
  await page.getByRole("button", { name: "切换到英文" }).click();
  await expect(toggle).toHaveAccessibleName("Switch to light mode");
  await expect(page.locator(".theme-picker, .theme-menu")).toHaveCount(0);
});

test("a saved appearance survives migration from a custom skin", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => {
    localStorage.setItem("tilesim-web.appearance.v1", "light");
    localStorage.setItem("tilesim-web.theme.v1", "custom");
    localStorage.setItem("tilesim-web.custom-color.v1", "#ff0080");
  });
  await openOffline(page);
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "light");
  expect(await page.locator("html").getAttribute("data-theme")).toBeNull();
  expect(await page.locator("html").evaluate((root) => root.style.getPropertyValue("--accent"))).toBe("");
  expect(await page.evaluate(() => localStorage.getItem("tilesim-web.theme.v1"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("tilesim-web.custom-color.v1"))).toBeNull();
});

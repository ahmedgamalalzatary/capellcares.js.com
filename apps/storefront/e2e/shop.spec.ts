import { expect, test } from "@playwright/test";

test("desktop next arrow advances a shop row and reveals the previous arrow", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/en/shop");

  const section = page.getByRole("region", { name: "Bestseller", exact: true });
  await expect(section).toBeVisible();

  const previous = section.getByRole("button", { name: "Previous" });
  const next = section.getByRole("button", { name: "Next" });

  await expect(previous).toBeDisabled();
  await expect(next).toBeEnabled();

  await next.click();

  await expect(previous).toBeEnabled();
});

test("the same next arrow follows the row's RTL direction", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/ar/shop");

  const section = page.getByRole("region", { name: "الأكثر مبيعًا", exact: true });
  await expect(section).toBeVisible();

  const previous = section.getByRole("button", { name: "السابق" });
  const next = section.getByRole("button", { name: "التالي" });

  await expect(previous).toBeDisabled();
  await expect(next).toBeEnabled();

  await next.click();

  await expect(previous).toBeEnabled();
});

test("the mega menu opens on hover, exposes reachable category links and closes", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/en/shop");

  const shop = page.getByRole("button", { name: "Shop" });
  await shop.hover();
  await expect(shop).toHaveAttribute("aria-expanded", "true");

  await page.getByRole("button", { name: "Skin Care" }).first().hover();
  const link = page.getByRole("link", { name: "All Skin Care", exact: true });
  await expect(link).toHaveAttribute("href", "/en/category/skin-care-1");

  await page.mouse.move(4, 4);
  await expect.poll(() => shop.getAttribute("aria-expanded")).toBe("false");
});

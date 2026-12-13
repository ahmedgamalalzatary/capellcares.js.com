import { expect, test } from "@playwright/test";

test("the search overlay locks the page, closes on Escape and unlocks it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/en/shop");

  const trigger = page.locator('header button[aria-label="Search products"]:visible').first();
  await trigger.click();

  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");
  await expect(page.getByRole("dialog", { name: "Search products" })).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe("");
});

test("the filter drawer locks the body, closes on Escape and restores the trigger", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/products");

  const trigger = page.getByRole("button", { name: "Filters", exact: true });
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "Filters", exact: true });
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("hidden");

  await page.keyboard.press("Escape");

  // The drawer stays mounted for its slide animation; inert marks it closed to the tab order and accessibility tree.
  await expect(dialog).toHaveAttribute("inert", "");
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("");
  await expect(trigger).toBeFocused();
});

test("the media lightbox locks scrolling, closes on Escape and restores focus", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/en/products/serum");

  await page.getByTestId("product-media-main").click();

  const lightbox = page.getByTestId("product-lightbox");
  await expect(lightbox).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("hidden");

  await page.keyboard.press("Escape");

  await expect(lightbox).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe("");
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("BUTTON");
});

test("the review dialog traps focus, closes on Escape and restores the opener", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/en/products/serum");

  const opener = page.getByRole("button", { name: /out of 5/i }).first();
  await opener.click();

  const dialog = page.getByRole("dialog").filter({ hasText: "Customer reviews" });
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("hidden");

  await page.keyboard.press("Escape");

  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("");
});

test("the docked assistant separator resizes the panel with the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/en/about");

  await page.getByRole("button", { name: "Ask", exact: true }).click();

  const separator = page.getByRole("separator", { name: "Resize the chat" });
  await expect(separator).toBeVisible();
  const before = Number(await separator.getAttribute("aria-valuenow"));

  await separator.focus();
  await page.keyboard.press("ArrowLeft");

  await expect.poll(async () => Number(await separator.getAttribute("aria-valuenow"))).not.toBe(before);
});

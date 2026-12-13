import { expect, test } from "@playwright/test";

const viewports = [
  { label: "desktop", width: 1280, height: 600, hasTouch: false },
  { label: "touch", width: 390, height: 700, hasTouch: true }
] as const;

for (const viewport of viewports) {
  test(`${viewport.label} viewport scrolls a static page with the page itself, not a locked body`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/en/about");

    await expect(page.getByRole("heading", { level: 1, name: "About Us" })).toBeVisible();

    const scrollable = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    expect(scrollable).toBeGreaterThan(200);

    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, 600);

    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });
}

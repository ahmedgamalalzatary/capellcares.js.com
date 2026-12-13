import { expect, test } from "@playwright/test";
import { swipe } from "./touch";

const viewports = [
  { label: "desktop", width: 1280, height: 600, hasTouch: false },
  { label: "touch", width: 390, height: 700, hasTouch: true }
] as const;

for (const viewport of viewports) {
  test.describe(viewport.label, () => {
    test.use({ hasTouch: viewport.hasTouch, isMobile: viewport.hasTouch, viewport: { width: viewport.width, height: viewport.height } });

    test("scrolls the page with the viewport's input device", async ({ page }) => {
      await page.goto("/en/about");
      await expect(page.getByRole("heading", { level: 1, name: "About Us" })).toBeVisible();
      const x = viewport.width / 2;
      if (viewport.hasTouch) {
        await swipe(page, x, 540, 0, -320);
      } else {
        await page.mouse.move(x, viewport.height / 2);
        await page.mouse.wheel(0, 600);
      }
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    });
  });
}

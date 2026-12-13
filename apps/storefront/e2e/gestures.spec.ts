import { expect, test, type Locator } from "@playwright/test";

async function swipeLeft(card: Locator) {
  const link = card.locator("a").first();
  const box = await link.boundingBox();
  if (!box) throw new Error("card has no box");
  const y = box.y + box.height / 2;
  const start = { pointerId: 1, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true };
  await link.dispatchEvent("pointerdown", { ...start, clientX: box.x + box.width - 16, clientY: y });
  await link.dispatchEvent("pointermove", { ...start, clientX: box.x + 24, clientY: y });
  await link.dispatchEvent("pointerup", { ...start, clientX: box.x + 24, clientY: y });
}

test("a product card swipes through its pictures on a touch viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/products");

  const card = page.getByTestId("card-image-carousel").first();
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-active-index", "0");

  await swipeLeft(card);

  await expect(card).toHaveAttribute("data-active-index", "1");
});

test("a sideways swipe inside a shop row leaves the card picture alone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/shop");

  const rowCard = page.getByRole("region", { name: "Bestseller", exact: true })
    .getByTestId("card-image-carousel").first();
  await expect(rowCard).toBeVisible();
  await expect(rowCard).toHaveAttribute("data-active-index", "0");

  await swipeLeft(rowCard);

  await expect(rowCard).toHaveAttribute("data-active-index", "0");
});

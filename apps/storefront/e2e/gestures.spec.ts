import { expect, test, type Locator } from "@playwright/test";
import { swipe } from "./touch";

test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  // Next blocks optimization of the local fixture host. Keep the original image URLs for slide assertions.
  await page.route("**/_next/image?*", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="pink"/></svg>'
  }));
});

async function swipeLeft(card: Locator) {
  await card.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = await card.boundingBox();
  if (!box) throw new Error("card has no box");
  await swipe(card.page(), box.x + box.width - 16, box.y + box.height / 2, 32 - box.width, 0);
}

test("a product card swipes through its pictures on a touch viewport", async ({ page }) => {
  await page.goto("/en/products");

  const card = page.getByTestId("card-image-carousel").first();
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-active-index", "0");

  await swipeLeft(card);

  await expect(card).toHaveAttribute("data-active-index", "1");
  const activeImage = card.getByRole("img", { name: "Serum" });
  await expect(activeImage).toHaveAttribute("src", /serum-en-2/);
  // The card crops the image vertically. Check the slide has reached the card's center.
  const center = (locator: Locator) => locator.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return rect.left + rect.width / 2;
  });
  await expect.poll(async () => Math.abs(await center(activeImage) - await center(card))).toBeLessThan(1);
  await expect(page).toHaveURL(/\/en\/products$/);
});

test("a sideways swipe inside a shop row leaves the card picture alone", async ({ page }) => {
  await page.goto("/en/shop");

  const rowCard = page.getByRole("region", { name: "Bestseller", exact: true })
    .getByTestId("card-image-carousel").first();
  await expect(rowCard).toBeVisible();
  await expect(rowCard).toHaveAttribute("data-active-index", "0");

  const left = () => rowCard.evaluate((el) => el.getBoundingClientRect().left);
  const start = await left();
  await swipeLeft(rowCard);
  await expect.poll(left).toBeLessThan(start - 40);

  await expect(rowCard).toHaveAttribute("data-active-index", "0");
});

test("tapping a product picture opens its detail page", async ({ page }) => {
  await page.goto("/en/products");
  const card = page.getByTestId("card-image-carousel").first();
  await card.getByRole("link", { name: "Serum" }).tap();
  await expect(page).toHaveURL(/\/en\/products\/serum$/);
  await expect(page.getByTestId("product-media-main")).toBeVisible();
});

import { test, expect } from "@playwright/test";

async function startNewGame(page) {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/game/", { waitUntil: "domcontentloaded" });
  const scenarioDialog = page.locator("#scenario-select-dialog");
  await expect(scenarioDialog).toBeVisible();
  await page.locator('[data-start-faction="faction_dong_zhuo"]').click();
  await expect(scenarioDialog).toBeHidden();
  await expect.poll(async () => page.locator("#world-map .map-node").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(11);
  await expect(page.locator("#city-float-card")).toBeHidden();
  return pageErrors;
}

test("desktop: city card opens, closes, and stays closed after a full UI rerender", async ({ page }) => {
  const pageErrors = await startNewGame(page);
  const map = page.locator("#world-map");
  await expect(map).toBeVisible();

  const city = page.locator("#world-map .map-node.city-player").first();
  await expect(city).toBeVisible();
  await city.click();

  const card = page.locator("#city-float-card");
  await expect(card).toBeVisible();
  await expect(card.locator("[data-city-card-close]")).toBeVisible();
  await card.locator("[data-city-card-close]").click();
  await expect(card).toBeHidden();

  // Force the full game render path twice; a dismissed card must not reappear.
  await page.locator('.hud-nav-button[data-view="勢"]').click();
  await expect(page.locator("#detail-panel")).toHaveClass(/open/);
  await page.locator("#close-detail-panel").click();
  await expect(page.locator("#detail-panel")).not.toHaveClass(/open/);
  await expect(card).toBeHidden();

  expect(pageErrors).toEqual([]);
});

test("mobile: strategic map remains visible and the city card can be dismissed by touch", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Touch interaction is covered by the mobile browser project.");
  const pageErrors = await startNewGame(page);
  await expect(page.locator(".map-section")).toBeVisible();

  const city = page.locator("#world-map .map-node.city-player").first();
  await city.tap();

  const card = page.locator("#city-float-card");
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);

  await card.locator("[data-city-card-close]").tap();
  await expect(card).toBeHidden();
  expect(pageErrors).toEqual([]);
});

test("map background tap dismisses the selected city card", async ({ page }) => {
  await startNewGame(page);
  const city = page.locator("#world-map .map-node.city-player").first();
  await city.click();
  const card = page.locator("#city-float-card");
  await expect(card).toBeVisible();

  const mapBox = await page.locator("#world-map").boundingBox();
  await page.locator("#world-map").click({
    position: { x: mapBox.width - 12, y: mapBox.height - 12 }
  });
  await expect(card).toBeHidden();
});


test("Escape dismisses the city card on desktop and mobile browsers", async ({ page }) => {
  await startNewGame(page);
  const city = page.locator("#world-map .map-node.city-player").first();
  await city.click();
  const card = page.locator("#city-float-card");
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
});

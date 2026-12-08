import { test, expect } from '@playwright/test';

// Visitor flow: browse the archive and confirm every card is a real, fully decoded photograph
// (no placeholder badge, non-zero natural dimensions).
test('gallery renders all eight photographs uncropped', async ({ page }) => {
  await page.goto('/ko/works');

  const cards = page.locator('.work-card');
  await expect(cards).toHaveCount(8);
  await expect(page.locator('.work-card img')).toHaveCount(8);
  await expect(page.locator('.art-flag')).toHaveCount(0);

  await page.waitForLoadState('networkidle');
  const allLoaded = await page.evaluate(() =>
    [...document.querySelectorAll('.work-card img')].every((img) => img.complete && img.naturalWidth > 0)
  );
  expect(allLoaded).toBe(true);

  // Every photo carries its attribution link.
  await expect(page.locator('.work-credit a')).toHaveCount(8);
});

test('home page teaser shows the first four works in two columns', async ({ page }) => {
  await page.goto('/zh-CN');
  const grid = page.locator('.works-grid--teaser');
  await expect(grid.locator('.work-card')).toHaveCount(4);
  await expect(grid).toHaveCSS('column-count', '2');
});

test('runtime environment keeps header and advisor usable on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/zh-CN');
  await expect(page.locator('.brand')).toBeVisible();
  await expect(page.locator('#ai-launcher')).toBeVisible();

  await page.click('#ai-launcher');
  const panel = page.locator('#ai-panel');
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});
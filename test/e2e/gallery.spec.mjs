import { test, expect } from '@playwright/test';

// Visitor flow: browse the archive and confirm every card is a real, fully decoded photograph
// (no placeholder badge, non-zero natural dimensions).
test('gallery renders all eight photographs uncropped', async ({ page }) => {
  await page.goto('/ko/works');

  const cards = page.locator('.work-card');
  await expect(cards).toHaveCount(8);
  await expect(page.locator('.work-card img')).toHaveCount(8);
  await expect(page.locator('.art-flag')).toHaveCount(0);

  // Each card now carries a commentary, so the lower photographs are still lazy at first paint.
  // Scroll the way a visitor would before asking whether every image actually decoded — and force
  // instant scrolling, because the site sets `scroll-behavior: smooth`, which turns a stepped
  // scrollTo loop into a chain of interrupted animations that never reaches the bottom.
  await page.evaluate(async () => {
    const step = window.innerHeight;
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
  });
  await expect
    .poll(async () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.work-card img')].filter((img) => img.complete && img.naturalWidth > 0).length
      )
    )
    .toBe(8);

  // Every photo carries its attribution link.
  await expect(page.locator('.work-credit a')).toHaveCount(8);
});

// The commentary is the part a buyer reads, so it has to be visible on screen — not merely present
// in the HTML — while the home teaser keeps its compact cards.
test('archive cards show the three-part commentary, the home teaser stays compact', async ({ page }) => {
  await page.goto('/en/works');
  const blocks = page.locator('.work-detail');
  await expect(blocks).toHaveCount(8);
  await expect(blocks.first().locator('dt')).toHaveCount(3);

  const copy = await blocks.first().locator('dd').allTextContents();
  expect(copy.every((text) => text.trim().length > 60)).toBe(true);
  await expect(blocks.first()).toBeVisible();

  await page.goto('/en');
  await expect(page.locator('.work-detail')).toHaveCount(0);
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
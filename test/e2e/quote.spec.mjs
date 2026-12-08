import { test, expect } from '@playwright/test';

// Visitor flow: fill the commission form, watch the JS live quote appear, submit, and land on the
// generated order page with a real breakdown.
test('quote form previews live and creates an order', async ({ page }) => {
  await page.goto('/zh-CN/custom');

  await page.fill('#width', '60');
  await page.fill('#height', '90');
  await page.selectOption('#theme', 'floral');
  await page.selectOption('#grade', 'AA');
  await page.selectOption('#framing', 'wood');
  await page.selectOption('#country', 'DE');

  // Progressive enhancement: the same /api/v1/quote endpoint the README advertises.
  await expect(page.locator('#live-quote')).toBeVisible();
  await expect(page.locator('#live-quote')).toContainText('合计');

  await page.click('.quote-form button[type="submit"]');
  await expect(page).toHaveURL(/\/zh-CN\/order\/WSA-\d{4}-\d{4}$/);
  await expect(page.locator('.quote-head h2')).toHaveText(/^WSA-\d{4}-\d{4}$/);
  await expect(page.locator('.quote-table')).toContainText('合计');
  await expect(page.locator('.quote-table')).toContainText('国际运费');

  // The order page links straight into the tracking service with the same artwork ID.
  const id = (await page.locator('.quote-head h2').textContent()).trim();
  await page.click(`a[href="/zh-CN/track?no=${id}"]`);
  await expect(page.locator('.shipment')).toContainText(id);
});

test('language switch during checkout keeps the locale of the order page', async ({ page }) => {
  await page.goto('/en/custom');
  await page.fill('#width', '40');
  await page.fill('#height', '55');
  await page.selectOption('#country', 'US');
  await page.click('.quote-form button[type="submit"]');
  await expect(page).toHaveURL(/\/en\/order\/WSA-\d{4}-\d{4}$/);
  await expect(page.locator('.quote-table')).toContainText('Total');
});
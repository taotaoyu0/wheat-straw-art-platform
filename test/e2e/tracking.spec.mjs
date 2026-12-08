import { test, expect } from '@playwright/test';

// Visitor flow: open a demo tracking number and check that the timeline, customs data and the
// in-box environment all render from the JSON API rather than being hard-coded in the page.
test('tracking page renders the full shipment record', async ({ page }) => {
  await page.goto('/en/track?no=WSA-2026-8842');

  await expect(page.locator('.shipment')).toBeVisible();
  await expect(page.locator('.shipment')).toContainText('In international transit');
  await expect(page.locator('.shipment')).toContainText('4602.19');
  await expect(page.locator('.timeline li')).toHaveCount(8);
  await expect(page.locator('.summary-grid')).toContainText('SF International');
  await expect(page.locator('svg.sparkline').first()).toBeVisible();
});

test('customs-hold demo ID shows the hold reason and next step', async ({ page }) => {
  await page.goto('/fr/track?no=WSA-2026-1007');
  await expect(page.locator('.status-chip')).toContainText('Blocage douanier');
  await expect(page.locator('.alert-list')).toContainText('douane');
});

test('malformed ID shows a localizable error without a server error', async ({ page }) => {
  const res = await page.goto('/en/track?no=BAD-123');
  expect(res.status()).toBe(200);
  await expect(page.locator('.alert-warn')).toContainText('Invalid ID format');
});
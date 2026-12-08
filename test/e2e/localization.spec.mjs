import { test, expect } from '@playwright/test';

// Visitor flow: land on the Chinese home page, hop to Japanese from the language menu, and confirm
// the page itself (not just the menu) is translated.
test('language switcher keeps the page and translates the hero', async ({ page }) => {
  await page.goto('/zh-CN');
  await expect(page.locator('h1')).toContainText('麦秆');

  await page.click('.lang-switch summary');
  await expect(page.locator('.lang-switch a[hreflang]')).toHaveCount(6);

  await page.click('.lang-switch a[hreflang="ja"]');
  await expect(page).toHaveURL(/\/ja$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.locator('h1')).toContainText('麦わら');
  await expect(page.locator('.site-nav')).toContainText('見積依頼');
});

test('works page keeps the current path when switching language', async ({ page }) => {
  await page.goto('/en/works');
  await page.click('.lang-switch summary');
  await page.click('.lang-switch a[hreflang="ko"]');
  await expect(page).toHaveURL(/\/ko\/works$/);
  await expect(page.locator('h1')).toContainText('밀짚화');
});
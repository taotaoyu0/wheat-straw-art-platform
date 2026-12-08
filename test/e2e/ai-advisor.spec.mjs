import { test, expect } from '@playwright/test';

// Visitor flow: open the header advisor, describe a piece, and receive a real archive photo plus a
// reference quote — the same pricing model used by the quote form.
test('AI advisor answers with a real reference photo and a quote', async ({ page }) => {
  await page.goto('/zh-CN');

  await page.click('#ai-launcher');
  await expect(page.locator('#ai-panel')).toBeVisible();
  await expect(page.locator('#ai-panel')).not.toHaveAttribute('hidden', '');

  await page.fill('#ai-input', '画一张 60×90 的菊花小鸟，送德国客户');
  await page.click('#ai-form button[type="submit"]');

  const bot = page.locator('.ai-msg-bot').last();
  await expect(bot).toContainText('60×90');
  await expect(bot.locator('.ai-art img')).toBeVisible();
  await expect(bot.locator('.ai-art img')).toHaveAttribute('src', /\/images\/works\/.+\.jpg$/);
  await expect(bot.locator('.ai-quote')).toBeVisible();
  await expect(bot.locator('.ai-quote')).toContainText('参考报价');

  // Clicking outside closes the dropdown; the launcher reopens it.
  await page.mouse.click(600, 400);
  await expect(page.locator('#ai-panel')).toBeHidden();
  await page.click('#ai-launcher');
  await expect(page.locator('#ai-panel')).toBeVisible();
});

test('AI advisor understands Japanese price questions', async ({ page }) => {
  await page.goto('/ja');
  await page.click('#ai-launcher');
  await page.fill('#ai-input', '菊と小鳥、60×90cm、ドイツ向けの見積は？');
  await page.click('#ai-form button[type="submit"]');

  const bot = page.locator('.ai-msg-bot').last();
  await expect(bot).toContainText('60×90cm');
  await expect(bot.locator('.ai-quote-total')).toContainText('￥');
});
import { test, expect } from '@playwright/test';

// Visitor flow for the new header entry. The demo has no account system, so the interesting
// assertions are that the panel behaves, the validation speaks, and nothing ever leaves the page.
test('login and sign-up open one panel and never send what was typed', async ({ page }) => {
  const apiCalls = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/')) apiCalls.push(path);
  });

  await page.goto('/en');
  const panel = page.locator('#account-panel');
  await expect(panel).toBeHidden();

  await page.click('button[data-account-mode="login"]');
  await expect(panel).toBeVisible();
  await expect(page.locator('#account-title')).toHaveText('Log in to your buyer account');
  await expect(page.locator('#account-confirm-field')).toBeHidden();

  // Empty submit: both fields answer, nothing is transmitted.
  await page.click('#account-submit');
  await expect(page.locator('[data-error-for="email"]')).toHaveText('Enter a valid email, e.g. buyer@studio.example');
  await expect(page.locator('[data-error-for="password"]')).toHaveText('Use at least 8 characters');
  await expect(page.locator('#account-notice')).toBeHidden();

  // Valid submit: the notice shows and the password is wiped from the field.
  await page.fill('#account-email', 'buyer@studio.example');
  await page.fill('#account-password', 'demo-password-2026');
  await page.click('#account-submit');
  await expect(page.locator('#account-notice')).toContainText('there is no account system');
  await expect(page.locator('#account-password')).toHaveValue('');
  await expect(page.locator('[data-error-for="email"]')).toBeHidden();

  // Switch to sign-up: the confirm field appears with its own wording.
  await page.click('#account-switch-btn');
  await expect(page.locator('#account-title')).toHaveText('Create a buyer account');
  await expect(page.locator('#account-confirm-field')).toBeVisible();
  await expect(page.locator('#account-submit')).toHaveText('Create account');

  await page.fill('#account-password', 'another-demo-2026');
  await page.fill('#account-confirm', 'typed-it-differently');
  await page.click('#account-submit');
  await expect(page.locator('[data-error-for="confirm"]')).toHaveText('The two passwords do not match');

  expect(apiCalls).toEqual([]);
});

test('the panel closes on escape and on a click outside', async ({ page }) => {
  await page.goto('/zh-CN');
  const panel = page.locator('#account-panel');

  await page.click('button[data-account-mode="register"]');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  await page.click('button[data-account-mode="register"]');
  await expect(panel).toBeVisible();
  await page.click('h1');
  await expect(panel).toBeHidden();

  // Closing wipes the password even when the visitor walked away mid-form.
  await page.click('button[data-account-mode="login"]');
  await page.fill('#account-password', 'left-this-here');
  await page.click('#account-close');
  await expect(page.locator('#account-password')).toHaveValue('');
});

test('the account panel stays inside a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ko');
  await page.click('button[data-account-mode="login"]');
  const box = await page.locator('#account-panel').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await expect(page.locator('#account-email')).toBeVisible();
});

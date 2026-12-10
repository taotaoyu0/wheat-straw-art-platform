import { test, expect } from '@playwright/test';

// Visitor flow for the header entry, which now talks to /api/v1/auth/*. The interesting assertions
// are that client-side validation stays instant (no request fired), that the server's localized
// errors are what the visitor ends up reading, and that the typed secret never survives the answer.
test('sign-up and login go through the auth API and echo its errors in the visitor language', async ({ page }) => {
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
  // Opening the panel asks who is signed in.
  await expect.poll(() => apiCalls.filter((path) => path === '/api/v1/auth/session').length).toBeGreaterThan(0);

  // Empty submit: both fields answer locally, so no request leaves the page.
  const beforeInvalid = apiCalls.length;
  await page.click('#account-submit');
  await expect(page.locator('[data-error-for="email"]')).toHaveText('Enter a valid email, e.g. buyer@studio.example');
  await expect(page.locator('[data-error-for="password"]')).toHaveText('Use at least 8 characters');
  await expect(page.locator('#account-notice')).toBeHidden();
  expect(apiCalls.length).toBe(beforeInvalid);

  // Switch to sign-up: the confirm field appears with its own wording.
  await page.click('#account-switch-btn');
  await expect(page.locator('#account-title')).toHaveText('Create a buyer account');
  await expect(page.locator('#account-confirm-field')).toBeVisible();
  await expect(page.locator('#account-submit')).toHaveText('Create account');

  await page.fill('#account-email', 'buyer@studio.example');
  await page.fill('#account-password', 'demo-password-2026');
  await page.fill('#account-confirm', 'typed-it-differently');
  await page.click('#account-submit');
  await expect(page.locator('[data-error-for="confirm"]')).toHaveText('The two passwords do not match');
  expect(apiCalls.length).toBe(beforeInvalid);

  // A real sign-up reaches the API and lands the panel in the signed-in state.
  await page.fill('#account-confirm', 'demo-password-2026');
  await page.click('#account-submit');
  await expect(page.locator('#account-notice')).toContainText('Signed in as buyer@studio.example');
  await expect(page.locator('#account-title')).toHaveText('Buyer account signed in');
  await expect(page.locator('#account-password')).toHaveValue('');
  await expect(page.locator('#account-submit')).toBeHidden();
  expect(apiCalls).toContain('/api/v1/auth/csrf');
  expect(apiCalls).toContain('/api/v1/auth/register');

  // Sign out, then get the server's rejection of a bad password — the copy is the API's, not the
  // client's, which is what proves the round-trip.
  await page.click('#account-switch-btn');
  await expect(page.locator('#account-title')).toHaveText('Log in to your buyer account');
  await expect(page.locator('#account-notice')).toContainText('Signed out.');

  await page.fill('#account-email', 'buyer@studio.example');
  await page.fill('#account-password', 'definitely-not-it');
  await page.click('#account-submit');
  await expect(page.locator('[data-error-for="password"]')).toHaveText('Email or password is not right.');
  await expect(page.locator('#account-password')).toHaveValue('');
  expect(apiCalls).toContain('/api/v1/auth/login');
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

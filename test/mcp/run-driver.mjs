// Local browser-driver fallback for the MCP flow checklist.
// Drives the same five visitor flows as test/e2e/*.spec.mjs, using the project's installed
// Playwright. It does NOT speak MCP — it exists so the flows can be re-checked offline when
// an MCP session is not mounted. Start the app first: `npm start` (PORT env overrides 3000).
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) throw new Error(`assertion failed: ${name}`);
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });

// 1. 语言切换 中 → 日
{
  const page = await browser.newPage({ baseURL: BASE, viewport: { width: 1280, height: 840 } });
  await page.goto('/zh-CN');
  check('ZH home h1 mentions 麦秆', await page.locator('h1').textContent().then((t) => t.includes('麦秆')));
  await page.click('.lang-switch summary');
  check('language menu lists 6 locales', await page.locator('.lang-switch a[hreflang]').count() === 6);
  await page.click('.lang-switch a[hreflang="ja"]');
  const urlJa = /\/ja$/.test(await page.url());
  const langJa = (await page.locator('html').getAttribute('lang')) === 'ja';
  const h1Ja = (await page.locator('h1').textContent()).includes('麦わら');
  check('switched to JA url/lang/heading', urlJa && langJa && h1Ja);
  await page.close();
}

// 2. 定制询价 → 订单页
{
  const page = await browser.newPage({ baseURL: BASE, viewport: { width: 1280, height: 840 } });
  await page.goto('/zh-CN/custom');
  await page.fill('#width', '60');
  await page.fill('#height', '90');
  await page.selectOption('#theme', 'floral');
  await page.selectOption('#grade', 'AA');
  await page.selectOption('#framing', 'wood');
  await page.selectOption('#country', 'DE');
  const liveVisible = await page.locator('#live-quote').isVisible();
  const liveText = await page.locator('#live-quote').textContent();
  check('live quote preview visible', liveVisible && liveText.includes('合计'));
  await page.click('.quote-form button[type="submit"]');
  check('lands on order page with WSA id', /\/zh-CN\/order\/WSA-\d{4}-\d{4}$/.test(await page.url()));
  const table = await page.locator('.quote-table').textContent();
  check('order table shows total and freight', table.includes('合计') && table.includes('国际运费'));
  const orderId = (await page.locator('.quote-head h2').textContent()).trim();
  await page.click(`a[href="/zh-CN/track?no=${orderId}"]`);
  check('order number appears on tracking page', (await page.locator('.shipment').textContent()).includes(orderId));
  await page.close();
}

// 3. 物流查询 8842
{
  const page = await browser.newPage({ baseURL: BASE, viewport: { width: 1280, height: 840 } });
  await page.goto('/en/track?no=WSA-2026-8842');
  const shipment = await page.locator('.shipment').textContent();
  check('shipment shows transit status and HS code', shipment.includes('In international transit') && shipment.includes('4602.19'));
  check('timeline has 8 nodes', await page.locator('.timeline li').count() === 8);
  const summary = await page.locator('.summary-grid').textContent();
  check('summary shows carrier and humidity sparkline', summary.includes('SF International') && (await page.locator('svg.sparkline').count()) > 0);
  await page.close();
}

// 4. AI 顾问
{
  const page = await browser.newPage({ baseURL: BASE, viewport: { width: 1280, height: 840 } });
  await page.goto('/zh-CN');
  await page.click('#ai-launcher');
  check('AI panel opens', await page.locator('#ai-panel').isVisible());
  await page.fill('#ai-input', '画一张 60×90 的菊花小鸟，送德国客户');
  await page.click('#ai-form button[type="submit"]');
  await page.waitForFunction(() => {
    const bots = [...document.querySelectorAll('.ai-msg-bot')];
    const last = bots[bots.length - 1];
    return last && !last.textContent.includes('正在铺麦秆');
  }, { timeout: 8000 });
  const bot = page.locator('.ai-msg-bot').last();
  check('bot replies with size', (await bot.textContent()).includes('60×90'));
  const src = await bot.locator('.ai-art img').getAttribute('src');
  check('bot returns a real archive photo', /\/images\/works\/.+\.jpg$/.test(src || ''));
  check('bot returns a quote card', (await bot.locator('.ai-quote').isVisible()) && (await bot.locator('.ai-quote').textContent()).includes('参考报价'));
  await page.mouse.click(600, 400);
  check('panel closes on outside click', await page.locator('#ai-panel').isHidden());
  await page.click('#ai-launcher');
  check('panel reopens', await page.locator('#ai-panel').isVisible());
  await page.close();
}

// 5. 画廊 8 张实拍图
{
  const page = await browser.newPage({ baseURL: BASE, viewport: { width: 1280, height: 840 } });
  await page.goto('/ko/works');
  check('gallery has 8 cards and 8 images', (await page.locator('.work-card').count()) === 8 && (await page.locator('.work-card img').count()) === 8);
  check('no placeholder badge', (await page.locator('.art-flag').count()) === 0);
  check('all images fully decoded', await page.evaluate(() => [...document.querySelectorAll('.work-card img')].every((img) => img.complete && img.naturalWidth > 0)));
  check('every card carries a credit link', (await page.locator('.work-credit a').count()) === 8);
  await page.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} flows passed against ${BASE}`);
process.exit(failed.length ? 1 : 0);

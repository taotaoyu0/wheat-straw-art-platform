import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { app, apiRate, corsAllow } = require('../server.js');
const images = require('../src/images.js');
const pricing = require('../src/services/pricing.js');
const logistics = require('../src/services/logistics.js');
const orderService = require('../src/services/orders.js');
const assistant = require('../src/services/assistant.js');
const advisorLlm = require('../src/services/advisor-llm.js');
const accounts = require('../src/services/accounts.js');
const i18n = require('../src/i18n.js');

const server = app.listen(0);
const origin = () => `http://127.0.0.1:${server.address().port}`;

test.after(() => server.close());

test('locales: all dictionaries expose the same key tree', () => {
  const paths = (node, prefix = '') =>
    Object.entries(node).flatMap(([key, value]) =>
      value && typeof value === 'object' && !Array.isArray(value) ? paths(value, `${prefix}${key}.`) : [`${prefix}${key}`]
    );
  const baseline = paths(i18n.dictionary('zh-CN')).sort();
  for (const locale of i18n.SUPPORTED.filter((code) => code !== 'zh-CN')) {
    assert.deepEqual(paths(i18n.dictionary(locale)).sort(), baseline, `${locale} key tree differs from zh-CN`);
  }
});

// 非遗 is the premise of the whole site, and it has been mistranslated before (en once rendered it
// as "non-heritage"). The term is therefore pinned from the Chinese source outward: every key that
// names it in zh-CN must name intangible cultural heritage in all six languages, and the wrong or
// truncated forms must appear nowhere in any dictionary.
test('locales: intangible cultural heritage is named correctly in every language', () => {
  const leaves = (node, prefix = '') => {
    if (Array.isArray(node)) return node.flatMap((item, index) => leaves(item, `${prefix}${index}.`));
    if (node && typeof node === 'object') return Object.entries(node).flatMap(([key, value]) => leaves(value, `${prefix}${key}.`));
    return [{ path: prefix.slice(0, -1), text: node }];
  };

  const TERMS = {
    'zh-CN': { standard: /非遗|非物质文化遗产/, banned: [] },
    en: { standard: /intangible(?:[- ]cultural)?[- ]heritage|\bICH\b/i, banned: [/non-heritage/i] },
    fr: { standard: /immatériel/i, banned: [/non-patrimoine/i, /\bvisita\b/] },
    es: { standard: /inmaterial/i, banned: [/no patrimonio/i] },
    ja: { standard: /無形文化遺産/, banned: [/無形遺産/] },
    ko: { standard: /무형문화유산/, banned: [/무형유산/] },
  };

  const namedKeys = new Set(
    leaves(i18n.dictionary('zh-CN'))
      .filter((leaf) => typeof leaf.text === 'string' && TERMS['zh-CN'].standard.test(leaf.text))
      .map((leaf) => leaf.path)
  );
  assert.ok(namedKeys.size >= 4, `expected zh-CN to name 非遗 in several keys, found ${namedKeys.size}`);

  for (const [code, term] of Object.entries(TERMS)) {
    const dictionary = i18n.dictionary(code);
    for (const leaf of leaves(dictionary)) {
      if (typeof leaf.text !== 'string') continue;
      for (const banned of term.banned) {
        assert.equal(banned.test(leaf.text), false, `${code}: ${banned} must never appear → ${leaf.text.slice(0, 80)}`);
      }
    }
    for (const path of namedKeys) {
      const text = path.split('.').reduce((node, key) => (node === undefined ? undefined : node[key]), dictionary);
      assert.equal(typeof text, 'string', `${code}: missing ${path}`);
      assert.ok(term.standard.test(text), `${code}: ${path} should name intangible cultural heritage → ${text.slice(0, 90)}`);
    }
  }
});

test('i18n: translates, interpolates and falls back to zh-CN', () => {
  assert.equal(i18n.translate('en', 'nav.background'), 'Background');
  assert.equal(i18n.translate('fr', 'nav.logistics'), "Suivi d'envoi");
  assert.equal(i18n.translate('es', 'nav.custom'), 'Cotizar');
  assert.equal(i18n.translate('en', 'does.not.exist'), 'does.not.exist');
});

test('i18n: detectLocale honours Accept-Language weights', () => {
  assert.equal(i18n.detectLocale('fr-CA,fr;q=0.9,en;q=0.5'), 'fr');
  assert.equal(i18n.detectLocale('de,ja;q=0.8,es-MX;q=0.9'), 'es');
  assert.equal(i18n.detectLocale('zh-TW,zh;q=0.9'), 'zh-CN');
  assert.equal(i18n.detectLocale(undefined), 'zh-CN');
});

test('pricing: quote is deterministic and includes freight, duty and lead time', () => {
  const params = { width: 60, height: 90, grade: 'AA', theme: 'landscape', framing: 'museum', quantity: 2, country: 'DE' };
  const { generatedAt: _a, arrival: _b, ...first } = pricing.quote(params);
  const { generatedAt: _c, arrival: _d, ...second } = pricing.quote(params);
  assert.deepEqual(first, second);
  const result = pricing.quote(params);
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(result.lines.total, result.lines.subtotal + result.lines.discount + result.lines.packing + result.lines.rush + result.lines.freight + result.lines.duty);
  assert.ok(result.lines.discount <= 0, 'volume discount must not increase the price');
  assert.ok(result.lines.freight > 0 && result.lines.duty > 0);
  assert.ok(result.days.production > 0 && result.days.transitMin <= result.days.transitMax);
  assert.ok(new Date(result.arrival.latest) > new Date(result.arrival.earliest));
  assert.ok(new Date(result.arrival.earliest) >= new Date(result.generatedAt));
});

test('pricing: rejects invalid parameters with localizable error keys', () => {
  const result = pricing.quote({ width: 5, height: 90, grade: 'X', theme: 'nope', framing: 'museum', quantity: 0, country: 'ZZ' });
  assert.equal(result.ok, false);
  const fields = result.errors.map((error) => error.field);
  for (const field of ['size', 'quantity', 'grade', 'theme', 'country']) {
    assert.ok(fields.includes(field), `missing error for ${field}`);
  }
});

test('pricing: lead time stays plausible and the tracking ETA lands in the quoted window', () => {
  const params = { width: 80, height: 120, grade: 'AAA', theme: 'figure', framing: 'museum', quantity: 6, country: 'US' };
  const estimate = pricing.quote(params);
  assert.ok(estimate.days.production > 20 && estimate.days.production <= 140, `production ${estimate.days.production}d out of range`);

  const created = orderService.createOrder(params);
  assert.ok(created.ok, JSON.stringify(created.errors));
  const shipment = logistics.track(created.order.trackingNo, 'en').shipment;
  const eta = new Date(shipment.eta).getTime();
  const earliest = new Date(`${estimate.arrival.earliest}T00:00:00Z`).getTime();
  const latest = new Date(`${estimate.arrival.latest}T23:59:59Z`).getTime();
  assert.ok(eta >= earliest && eta <= latest, `ETA ${shipment.eta} outside ${estimate.arrival.earliest}..${estimate.arrival.latest}`);
  assert.equal(shipment.status, 'production');
  assert.equal(shipment.timeline.filter((event) => event.done).length, 1);
  assert.ok(new Date(shipment.lastUpdate).getTime() <= Date.now());
});

test('logistics: demo shipment yields a full timeline with no future completed events', () => {
  const { shipment } = logistics.track('WSA-2026-8842', 'en');
  assert.equal(shipment.sample, false);
  assert.equal(shipment.timeline.length, 8);
  assert.equal(shipment.status, 'in_transit');
  const now = Date.now();
  shipment.timeline.filter((event) => event.done).forEach((event) => {
    assert.ok(new Date(event.at).getTime() <= now + 60_000, `${event.key} completed in the future`);
  });
  assert.ok(shipment.timeline.every((event) => Boolean(event.at || event.plannedAt)));
  const stamps = shipment.timeline.map((event) => new Date(event.at || event.plannedAt).getTime());
  assert.deepEqual([...stamps].sort((a, b) => a - b), stamps, 'timeline is not chronologically ordered');
  assert.ok(new Date(shipment.eta).getTime() >= stamps[stamps.length - 2], 'eta precedes the planned tail of the timeline');
  assert.ok(shipment.customs.hsCode);
  assert.ok(shipment.condition.alerts.length >= 1);
});

test('logistics: a customs hold surfaces as a hold status with clearance stuck at current', () => {
  const { shipment } = logistics.track('WSA-2026-1007', 'zh-CN');
  assert.equal(shipment.status, 'customs_hold');
  assert.equal(shipment.customs.status, 'hold');
  assert.ok(shipment.customs.note, 'hold reason should be explained');
  const clearance = shipment.timeline.find((event) => event.key === 'import_customs');
  assert.equal(clearance.done, false);
  assert.equal(clearance.current, true);
  assert.ok(shipment.condition.alerts.includes('customs_hold'));
  assert.equal(shipment.timeline.filter((event) => event.current).length, 1);
});

test('logistics: unknown but well-formed IDs synthesise deterministic sample data', () => {
  const a = logistics.track('WSA-2024-1234', 'en').shipment;
  const b = logistics.track('wsa-2024-1234', 'fr').shipment;
  assert.equal(a.sample, true);
  assert.equal(a.trackingNo, b.trackingNo);
  assert.equal(a.status, b.status);
  assert.equal(a.destination.country, b.destination.country);
});

test('logistics: malformed IDs are refused', () => {
  assert.equal(logistics.track('nope', 'en').errorKey, 'logistics.errors.invalidFormat');
  assert.equal(logistics.track('', 'en').errorKey, 'logistics.errors.empty');
});

test('logistics: humidity outside the safe band raises an alert', () => {
  const { shipment } = logistics.track('WSA-2026-4200', 'en');
  assert.ok(shipment.condition.outOfRange.includes('humidity'));
  assert.ok(shipment.condition.alerts.includes('humidity_high'));
  assert.equal(shipment.status, 'exception');
});

test('http: redirects, renders every locale and switches language in the markup', async () => {
  const redirect = await fetch(`${origin()}/`, { redirect: 'manual' });
  assert.equal(redirect.status, 302);
  assert.match(redirect.headers.get('location'), /^\/(zh-CN|en|fr|es|ja|ko)$/);

  const expectations = {
    'zh-CN': '让一束麦秆',
    en: 'Wheat straw, turned into art',
    fr: 'De la paille de blé',
    es: 'Convertir un manojo',
    ja: '一本の麦わらが',
    ko: '한 줌의 밀짚이',
  };
  for (const [locale, needle] of Object.entries(expectations)) {
    const response = await fetch(`${origin()}/${locale}`, { headers: { 'Accept-Language': locale } });
    assert.equal(response.status, 200, `${locale} home failed`);
    const html = await response.text();
    assert.ok(html.includes(needle), `${locale} hero copy missing`);
    assert.ok(html.includes(`lang="${locale}"`), `${locale} html lang attribute missing`);
    assert.ok(html.includes(`href="/${locale}`), `${locale} self link missing`);
    i18n.SUPPORTED.forEach((other) => assert.ok(html.includes(`href="/${other}`), `${locale} is missing a link to ${other}`));
    for (const section of ['id="background"', 'id="innovation"', 'id="value"', 'id="process"']) {
      assert.ok(html.includes(section), `${locale} missing ${section}`);
    }
  }
});

test('http: tracking page renders a result in the requested language', async () => {
  const response = await fetch(`${origin()}/en/track?no=WSA-2026-8842`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(html.includes('WSA-2026-8842'));
  assert.ok(html.includes('In international transit'), 'localized status label missing');
  assert.ok(html.includes('Export clearance'), 'localized milestone missing');
  assert.ok(html.includes('4602.19'), 'HS code missing');
});

test('http: tracking page reports format errors', async () => {
  const response = await fetch(`${origin()}/en/track?no=BAD-123`);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.ok(html.includes('Invalid ID format'));
});

test('http: api health, quote, order creation and tracking round-trip', async () => {
  const health = await (await fetch(`${origin()}/api/health`)).json();
  assert.equal(health.status, 'ok');
  assert.deepEqual(health.locales.sort(), ['en', 'es', 'fr', 'ja', 'ko', 'zh-CN'].sort());

  const quote = await (await fetch(`${origin()}/api/v1/quote?width=45&height=60&grade=AA&theme=floral&framing=wood&quantity=3&country=JP`)).json();
  assert.equal(quote.ok, true);

  const bad = await fetch(`${origin()}/api/v1/quote?width=abc`);
  assert.equal(bad.status, 422);

  const created = await (await fetch(`${origin()}/api/v1/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ width: 50, height: 70, grade: 'AAA', theme: 'figure', framing: 'museum', quantity: 1, country: 'FR' }),
  })).json();
  assert.equal(created.ok, true);
  assert.match(created.order.trackingNo, /^WSA-\d{4}-\d{4}$/);

  const tracked = await (await fetch(`${origin()}/api/v1/track/${created.order.trackingNo}?lang=en`)).json();
  assert.equal(tracked.shipment.status, 'production');
  assert.equal(tracked.shipment.sample, false);

  const batch = await (await fetch(`${origin()}/api/v1/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ numbers: ['WSA-2025-3312', 'oops'], lang: 'en' }),
  })).json();
  assert.equal(batch.returned, 1);
  assert.equal(batch.results[1].ok, false);

  const countries = await (await fetch(`${origin()}/api/v1/countries?lang=es`)).json();
  assert.ok(countries.count >= 18);
  assert.equal(countries.countries.find((country) => country.code === 'JP').displayName, 'Japón');
});

test('http: quote form creates an order and the order page shows the breakdown', async () => {
  const form = new URLSearchParams({ width: '40', height: '55', grade: 'AA', theme: 'floral', framing: 'wood', quantity: '2', country: 'US' });
  const response = await fetch(`${origin()}/zh-CN/custom`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
    redirect: 'manual',
  });
  assert.equal(response.status, 303);
  const location = response.headers.get('location');
  assert.match(location, /^\/zh-CN\/order\/WSA-\d{4}-\d{4}$/);
  assert.match(response.headers.get('set-cookie') || '', /wsa_locale=zh-CN/);

  const page = await fetch(`${origin()}${location}`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('国际运费'), 'freight line missing');
  assert.ok(html.includes('合计'), 'total line missing');
  assert.ok(html.includes('订单已生成'), 'order heading missing');

  const invalid = await fetch(`${origin()}/en/custom`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'width=2&grade=X&theme=floral&framing=wood&quantity=1&country=US&height=3' });
  assert.equal(invalid.status, 422);
  const invalidHtml = await invalid.text();
  assert.match(invalidHtml, /Panel size must be between/);
  assert.match(invalidHtml, /Grade must be A, AA or AAA/);
});

test('images: a dropped-in photo replaces the generated placeholder', () => {
  const fixture = path.join(images.WORKS_ROOT, '_fixture.JPG');
  const remote = { id: 'milestone', image: 'https://example.org/works/milestone.jpg' };
  const local = { id: '_fixture', image: '/images/works/_fixture.jpg' };

  assert.equal(images.resolveArt({ id: 'milestone' }).kind, 'placeholder', 'a work without a file must stay a placeholder');
  assert.equal(images.resolveArt(remote).kind, 'photo');
  assert.equal(images.resolveArt(remote).remote, true);
  assert.equal(images.resolveArt(remote).src, 'https://example.org/works/milestone.jpg');

  fs.writeFileSync(fixture, Buffer.from('00', 'hex'));
  try {
    images.refresh();
    const resolved = images.resolveArt(local);
    assert.equal(resolved.kind, 'photo', 'uppercase extension should still resolve');
    assert.equal(resolved.src, '/images/works/_fixture.JPG');
    assert.equal(resolved.credit, null);
  } finally {
    fs.unlinkSync(fixture);
    images.refresh();
  }
  assert.equal(images.resolveArt(local).kind, 'placeholder');
});

test('http: works page flags missing photos instead of pretending they are real', async () => {
  const works = require('../src/data/works.json');
  const withPhotos = works.filter((work) => images.resolveArt(work).kind === 'photo').length;

  const zh = await (await fetch(`${origin()}/zh-CN/works`)).text();
  assert.equal((zh.match(/class="art-flag"/g) || []).length, works.length - withPhotos, 'badge count should match works without photos');
  assert.equal((zh.match(/<img src="\/images\/works\//g) || []).length, withPhotos, 'img count should match works with photos');
  assert.ok(zh.includes('待替换实拍图') || withPhotos === works.length, 'localized badge copy missing');

  const en = await (await fetch(`${origin()}/en/works`)).text();
  assert.ok(en.includes('Placeholder') || withPhotos === works.length, 'English badge missing');
});

test('http: unknown paths and unsupported locales render 404', async () => {
  const response = await fetch(`${origin()}/en/definitely-not-a-page`);
  assert.equal(response.status, 404);
  assert.match(await response.text(), /Page not found/);

  const badLocale = await fetch(`${origin()}/de`);
  assert.equal(badLocale.status, 404);
});

// The error handler is the one reply a visitor never expects, so it answers with a key like every
// other failure does - and a key is only localization if all six dictionaries can render it. It also
// has to keep the status the pipeline already worked out: a body over the express.json limit is the
// visitor's to fix, not a platform failure, and a JSON parse error says where the parse broke.
//
// These failures are produced inside the real pipeline rather than by adding a route at test time:
// Express matches in registration order, and the terminal 404 handler is installed when server.js is
// required, so a route appended by a test can never be reached.
test('http: a request that fails before routing keeps its own status and answers with a key', async () => {
  const oversized = await fetch(`${origin()}/api/v1/quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ width: 60, notes: 'x'.repeat(40 * 1024) }),
  });
  assert.equal(oversized.status, 413, 'a too-large body must not be reported as a platform failure');
  assert.match(oversized.headers.get('content-type') || '', /application\/json/);
  const tooLarge = await oversized.json();
  assert.equal(tooLarge.ok, false);
  assert.equal(tooLarge.error, 'common.tooLarge');

  const unparseable = await fetch(`${origin()}/api/v1/quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"width": 60,}',
  });
  assert.equal(unparseable.status, 400);
  const invalid = await unparseable.json();
  assert.equal(invalid.error, 'common.invalidRequest');

  // Neither reply may carry the library's own words: a parse error names a position in the payload.
  for (const body of [tooLarge, invalid]) {
    assert.equal('message' in body, false, `the body must not echo an internal message: ${JSON.stringify(body)}`);
    assert.equal(JSON.stringify(body).includes('JSON'), false, 'no parser prose may reach the visitor');
  }

  for (const locale of i18n.SUPPORTED) {
    const common = i18n.dictionary(locale).common;
    for (const key of ['serverError', 'invalidRequest', 'tooLarge']) {
      assert.ok(common[key] && common[key] !== `common.${key}`, `${locale} common.${key} is missing`);
    }
    const distinct = new Set([common.serverError, common.invalidRequest, common.tooLarge, common.rateLimited]);
    assert.equal(distinct.size, 4, `${locale} renders two different failures with one string`);
  }
});

// The allow-list is empty unless API_CORS_ORIGINS is set, and these cases must hold either way, so each
// one takes the list over for the duration and puts it back.
test('cors: an origin that is not on the list gets no cross-origin door', async () => {
  const saved = corsAllow.splice(0);
  try {
    const pre = await fetch(`${origin()}/api/v1/countries`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://not-allowed.example',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    assert.equal(pre.status, 403, 'a refused preflight is answered, not left to the 404 page');
    assert.equal(pre.headers.get('access-control-allow-origin'), null);
    assert.match(pre.headers.get('content-type') || '', /application\/json/);

    const get = await fetch(`${origin()}/api/health`, { headers: { Origin: 'https://not-allowed.example' } });
    assert.equal(get.status, 200, 'the same-origin use of the API is untouched by the guard');
    assert.equal(get.headers.get('access-control-allow-origin'), null);
  } finally {
    corsAllow.push(...saved);
  }
});

test('cors: an allowed origin gets a preflight the browser can act on', async () => {
  const saved = corsAllow.splice(0);
  corsAllow.push('https://buyer.example');
  try {
    const pre = await fetch(`${origin()}/api/v1/track`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://buyer.example',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), 'https://buyer.example');
    assert.match(pre.headers.get('access-control-allow-methods') || '', /POST/);
    // The account panel posts X-CSRF-Token, so a preflight that forgets it breaks login cross-origin.
    assert.match(pre.headers.get('access-control-allow-headers') || '', /x-csrf-token/i);
    assert.match(pre.headers.get('access-control-max-age') || '', /^\d+$/);
    assert.equal(pre.headers.get('access-control-allow-credentials'), null, 'no cross-origin page may ride a session cookie');

    const get = await fetch(`${origin()}/api/v1/track/WSA-2026-8842`, { headers: { Origin: 'https://buyer.example' } });
    assert.equal(get.status, 200);
    assert.equal(get.headers.get('access-control-allow-origin'), 'https://buyer.example');
    assert.match(get.headers.get('vary') || '', /Origin/, 'a per-origin reply must not be served from CDN cache to another origin');
    // Without this the client's fetch() cannot read the header, and 429 handling fails silently.
    assert.match(get.headers.get('access-control-expose-headers') || '', /Retry-After/i);
  } finally {
    corsAllow.splice(0, corsAllow.length, ...saved);
  }
});

// The eight archive photos are press images with no commercial licence obtained, so the exposure
// that can be closed without a licensing decision is search indexing. Three controls, all asserted:
// robots.txt for the CDN (Vercel never enters Express for public/**), the X-Robots-Tag header for
// Express-served runs, and noimageindex on every page because the same photos are the site backdrop.
test('seo: unlicensed archive photographs stay out of search indexes', async () => {
  const robots = await fetch(`${origin()}/robots.txt`);
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get('content-type') || '', /text\/plain/);
  assert.match(await robots.text(), /^Disallow: \/images\/works\/$/m, 'robots.txt should block the photo directory');

  const photo = await fetch(`${origin()}/images/works/peacock.jpg`);
  assert.equal(photo.status, 200, 'the photo must still load for visitors');
  assert.equal(photo.headers.get('x-robots-tag'), 'noindex');

  const css = await fetch(`${origin()}/css/style.css`);
  assert.equal(css.headers.get('x-robots-tag'), null, 'only the archive photos should carry the tag');

  for (const locale of i18n.SUPPORTED) {
    for (const page of ['', '/works', '/track']) {
      const html = await (await fetch(`${origin()}/${locale}${page}`)).text();
      assert.ok(html.includes('<meta name="robots" content="noimageindex">'), `${locale}${page} missing noimageindex`);
      assert.ok(!html.includes('name="robots" content="noindex"'), `${locale}${page} should stay indexable as a page`);
    }
  }
});

// The header panel now talks to /api/v1/auth/*. Markup invariants survive (both buttons, no form
// action, no autofill bait); what changed is the transport assertion: the script may only reach the
// auth API of this origin, and never XMLHttpRequest or sendBeacon.
test('account: the header entry offers login and sign-up and aims at the auth API', async () => {
  for (const locale of i18n.SUPPORTED) {
    const dict = i18n.dictionary(locale);
    const page = await (await fetch(`${origin()}/${locale}`)).text();
    assert.equal((page.match(/data-account-mode="(login|register)"/g) || []).length, 2, `${locale} should render both buttons`);
    assert.ok(page.includes(`>${dict.account.login}<`), `${locale} login button label missing`);
    assert.ok(page.includes(`>${dict.account.register}<`), `${locale} sign-up button label missing`);
    assert.ok(page.includes('id="account-panel"'), `${locale} account panel missing`);
    assert.ok(page.includes('id="account-confirm-field" hidden'), `${locale} the confirm field should start hidden`);
    assert.ok(page.includes('/js/account.js'), `${locale} account script missing`);
    assert.match(page, /<form class="account-form"[^>]*autocomplete="off"/, `${locale} should not invite password autofill`);
    assert.ok(!/<form class="account-form"[^>]*action=/.test(page), `${locale} the account form must not post anywhere`);
    assert.ok(page.includes('data-endpoint="/api/v1/auth"'), `${locale} auth endpoint not advertised to the script`);
    // Every server-side error string has to be present, or the script would have to invent prose.
    for (const key of ['emailTaken', 'credentials', 'rateLimited', 'csrf', 'server']) {
      assert.ok(dict.account.errors[key], `${locale} account.errors.${key} missing`);
      assert.ok(page.includes(`data-error-${key.replace(/([A-Z])/g, '-$1').toLowerCase()}="`), `${locale} data-error-${key} not injected`);
    }
    assert.ok(page.includes('data-notice-signed-in="'), `${locale} signed-in notice not injected`);
    assert.ok(page.includes('data-signed-title="'), `${locale} signed-in title not injected`);
  }

  const script = await (await fetch(`${origin()}/js/account.js`)).text();
  assert.ok(script.includes('credentials: '), 'the auth calls must carry the session cookie');
  assert.ok(/fetch\(endpoint/.test(script), 'account.js should only fetch the advertised auth endpoint');
  assert.equal(script.includes('XMLHttpRequest'), false);
  assert.equal(script.includes('sendBeacon'), false);
  assert.equal(/fetch\(['"`]https?:/.test(script), false, 'account.js must not call off-origin URLs');
});

// A tiny cookie jar so the round-trip is tested the way a browser performs it.
function cookieJar() {
  const store = {};
  return {
    absorb(response) {
      for (const line of response.headers.getSetCookie ? response.headers.getSetCookie() : []) {
        const pair = line.split(';')[0];
        const split = pair.indexOf('=');
        store[pair.slice(0, split).trim()] = pair.slice(split + 1).trim();
      }
      return store;
    },
    header() {
      return Object.entries(store).map(([key, value]) => `${key}=${value}`).join('; ');
    },
    raw(name) {
      return store[name] || '';
    },
  };
}

async function authCall(jar, method, path, payload) {
  const headers = { Accept: 'application/json' };
  if (jar.header()) headers.Cookie = jar.header();
  let body;
  if (payload !== undefined) {
    headers['Content-Type'] = 'application/json';
    headers['X-CSRF-Token'] = jar.raw('wsa_csrf');
    body = JSON.stringify(payload);
  }
  const response = await fetch(`${origin()}${path}`, { method, headers, body });
  const cookies = jar.absorb(response);
  return { status: response.status, json: await response.json(), cookies, setCookie: response.headers.getSetCookie ? response.headers.getSetCookie() : [] };
}

test('auth api: register, session and logout round-trip over cookies', async () => {
  accounts.reset();
  const jar = cookieJar();

  const token = await authCall(jar, 'GET', '/api/v1/auth/csrf');
  assert.equal(token.status, 200);
  assert.ok(token.json.ok && token.json.token, 'a CSRF token has to be issued');
  assert.ok(/wsa_csrf=/.test(jar.raw('wsa_csrf') || jar.header()) || token.setCookie.some((c) => c.startsWith('wsa_csrf=')), 'the CSRF token must also ride as a cookie');
  assert.ok(token.setCookie.some((c) => !/HttpOnly/i.test(c)), 'the double-submit token has to stay readable to the page');

  const created = await authCall(jar, 'POST', '/api/v1/auth/register', { email: '  Buyer@Studio.Example ', password: 'demo-password-2026', confirm: 'demo-password-2026' });
  assert.equal(created.status, 200);
  assert.equal(created.json.ok, true);
  assert.equal(created.json.user.email, 'buyer@studio.example', 'the address is normalised before it is stored');
  assert.equal(Object.keys(created.json.user).join(','), 'email', 'no credential material may leave the server');
  const serialised = JSON.stringify(created.json).toLowerCase();
  assert.ok(!serialised.includes('password') && !serialised.includes('salt') && !serialised.includes('hash'), serialised);
  const sessionCookie = created.setCookie.find((line) => line.startsWith('wsa_session=')) || '';
  assert.ok(/HttpOnly/i.test(sessionCookie), 'the session cookie must be HttpOnly');
  assert.ok(/SameSite=lax/i.test(sessionCookie), 'the session cookie must be SameSite=lax');
  assert.ok(/Path=\//i.test(sessionCookie));

  const probed = await authCall(jar, 'GET', '/api/v1/auth/session');
  assert.equal(probed.json.signedIn, true);
  assert.equal(probed.json.user.email, 'buyer@studio.example');

  const out = await authCall(jar, 'POST', '/api/v1/auth/logout', {});
  assert.equal(out.json.ok, true);
  assert.equal((await authCall(jar, 'GET', '/api/v1/auth/session')).json.signedIn, false);

  // The password really was hashed, not compared loosely: the same one logs in, another one does not.
  const again = cookieJar();
  await authCall(again, 'GET', '/api/v1/auth/csrf');
  assert.equal((await authCall(again, 'POST', '/api/v1/auth/login', { email: 'BUYER@studio.example', password: 'demo-password-2026' })).json.ok, true);
  const wrong = cookieJar();
  await authCall(wrong, 'GET', '/api/v1/auth/csrf');
  const rejected = await authCall(wrong, 'POST', '/api/v1/auth/login', { email: 'buyer@studio.example', password: 'not-the-password' });
  assert.equal(rejected.status, 401);
  assert.equal(rejected.json.error, 'account.errors.credentials');

  const duplicate = cookieJar();
  await authCall(duplicate, 'GET', '/api/v1/auth/csrf');
  const clash = await authCall(duplicate, 'POST', '/api/v1/auth/register', { email: 'buyer@studio.example', password: 'another-demo-2026', confirm: 'another-demo-2026' });
  assert.equal(clash.status, 409);
  assert.equal(clash.json.error, 'account.errors.emailTaken');
  assert.equal(clash.json.field, 'email');
});

test('auth api: input is validated and a request without a CSRF token is refused', async () => {
  accounts.reset();
  const jar = cookieJar();
  await authCall(jar, 'GET', '/api/v1/auth/csrf');

  const badEmail = await authCall(jar, 'POST', '/api/v1/auth/register', { email: 'not-an-email', password: 'demo-password-2026' });
  assert.equal(badEmail.status, 400);
  assert.equal(badEmail.json.error, 'account.errors.email');
  assert.equal(badEmail.json.field, 'email');

  const shortPassword = await authCall(jar, 'POST', '/api/v1/auth/register', { email: 'craft@studio.example', password: 'short' });
  assert.equal(shortPassword.json.error, 'account.errors.password');
  assert.equal(shortPassword.json.field, 'password');

  const mismatch = await authCall(jar, 'POST', '/api/v1/auth/register', { email: 'craft@studio.example', password: 'demo-password-2026', confirm: 'typed-it-differently' });
  assert.equal(mismatch.json.error, 'account.errors.match');
  assert.equal(mismatch.json.field, 'confirm');
  assert.equal(accounts.stats().accounts, 0, 'a rejected sign-up must not create an account');

  const bare = await fetch(`${origin()}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'craft@studio.example', password: 'demo-password-2026' }),
  });
  assert.equal(bare.status, 403, 'a form post from another site carries no matching token pair');
  assert.equal((await bare.json()).error, 'account.errors.csrf');

  // Error keys must exist in every dictionary, otherwise the panel would render English prose.
  for (const locale of i18n.SUPPORTED) {
    const dict = i18n.dictionary(locale);
    for (const key of ['email', 'password', 'match', 'emailTaken', 'credentials', 'rateLimited', 'csrf', 'server']) {
      assert.ok(dict.account.errors[key] && dict.account.errors[key] !== `account.errors.${key}`, `${locale} account.errors.${key}`);
    }
    assert.ok(dict.account.noticeSignedIn.includes('{{email}}'), `${locale} noticeSignedIn lost its placeholder`);
  }
});

test('auth api: the login throttle locks out after repeated failures', async () => {
  accounts.reset();
  const jar = cookieJar();
  await authCall(jar, 'GET', '/api/v1/auth/csrf');
  await authCall(jar, 'POST', '/api/v1/auth/register', { email: 'locked@studio.example', password: 'demo-password-2026' });

  let last;
  for (let attempt = 0; attempt < accounts.RATE_MAX_ATTEMPTS; attempt += 1) {
    last = await authCall(jar, 'POST', '/api/v1/auth/login', { email: 'locked@studio.example', password: 'wrong-password' });
    assert.equal(last.status, 401, `attempt ${attempt + 1} should still answer as a bad credential`);
  }
  const throttled = await authCall(jar, 'POST', '/api/v1/auth/login', { email: 'locked@studio.example', password: 'demo-password-2026' });
  assert.equal(throttled.status, 429);
  assert.equal(throttled.json.error, 'account.errors.rateLimited');

  // A successful login clears the window, so a locked key is not a life sentence.
  accounts.reset();
  const fresh = cookieJar();
  await authCall(fresh, 'GET', '/api/v1/auth/csrf');
  assert.equal((await authCall(fresh, 'POST', '/api/v1/auth/login', { email: 'locked@studio.example', password: 'demo-password-2026' })).status, 401, 'the account store was reset, so the address is unknown again');
});

// The business endpoints are throttled the same way the auth ones are: refusals counted per visitor
// and per endpoint group, any accepted call clearing that window. These two cases pin both halves —
// the lock-out, and the reason the ceiling is safe for a visitor who is merely typing.
async function apiCall(method, path, payload) {
  const init = { method, headers: { Accept: 'application/json' } };
  if (payload !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(payload);
  }
  const response = await fetch(`${origin()}${path}`, init);
  return { status: response.status, headers: response.headers, json: await response.json() };
}

// The guard counts on the response 'finish' event, which lands a beat after the client has the body.
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const UNQUOTEABLE = { width: 1, height: 1, grade: 'Z', theme: 'nope', framing: 'nope', quantity: 0, country: 'ZZ' };
const QUOTABLE = { width: 60, height: 90, grade: 'AA', theme: 'floral', framing: 'wood', quantity: 2, country: 'DE' };

test('api rate limit: a run of refusals on one endpoint is refused with 429 and a localized key', async () => {
  apiRate.reset();
  try {
    for (let attempt = 0; attempt < apiRate.max; attempt += 1) {
      const refused = await apiCall('POST', '/api/v1/quote', UNQUOTEABLE);
      assert.equal(refused.status, 422, `attempt ${attempt + 1} should still read as a bad quote`);
    }
    await settle();

    const blockedCall = await apiCall('POST', '/api/v1/quote', QUOTABLE);
    assert.equal(blockedCall.status, 429, 'a valid quote is refused too — the visitor crossed the line, the parameters are not the question');
    assert.equal(blockedCall.json.error, 'common.rateLimited');
    assert.ok(blockedCall.json.retryAfterMs > 0, 'the body has to say how long to wait');
    assert.ok(Number(blockedCall.headers.get('retry-after')) > 0, 'so does Retry-After, for a client that only reads headers');

    // Each endpoint group carries its own window, and the un-throttled ones stay open.
    assert.equal((await apiCall('GET', '/api/v1/track/WSA-2026-8842')).status, 200, 'tracking keeps its own counter');
    assert.equal((await apiCall('GET', '/api/v1/countries')).status, 200, 'the reference list is not guarded at all');
    assert.equal((await apiCall('GET', '/api/health')).status, 200, 'health must stay reachable or the platform looks down');

    for (const locale of i18n.SUPPORTED) {
      const copy = i18n.dictionary(locale).common.rateLimited;
      assert.ok(copy && copy !== 'common.rateLimited', `${locale} common.rateLimited is missing`);
    }
  } finally {
    apiRate.reset();
  }
});

test('api rate limit: one accepted call clears the window, so filling in the form never trips it', async () => {
  apiRate.reset();
  try {
    // The live quote preview posts half-typed sizes on every keystroke, so refusals are normal here.
    // Two full ceilings, each broken by one accepted quote, must never reach 429.
    for (let round = 0; round < 2; round += 1) {
      for (let attempt = 0; attempt < apiRate.max - 1; attempt += 1) {
        assert.equal((await apiCall('POST', '/api/v1/quote', UNQUOTEABLE)).status, 422, `round ${round + 1} attempt ${attempt + 1}`);
      }
      await settle();
      assert.equal((await apiCall('POST', '/api/v1/quote', QUOTABLE)).status, 200, 'the quote itself has to work');
      await settle();
      assert.equal(apiRate.stats().failures, 0, 'an accepted request wipes that visitor\'s window');
    }
  } finally {
    apiRate.reset();
  }
});

test('works: every case is a real photograph with an attribution', () => {
  const works = require('../src/data/works.json');
  const credits = require('../public/images/works/credits.json');
  for (const work of works) {
    const art = images.resolveArt(work);
    assert.equal(art.kind, 'photo', `${work.id} should resolve to a real photo`);
    assert.ok(art.credit && art.credit.license, `${work.id} needs a licence`);
    assert.ok(art.credit.source, `${work.id} needs a source link`);
    assert.match(art.src, /^\/images\/works\/.+\.jpg$/);
  }
  assert.equal(Object.keys(credits).length, works.filter((work) => work.image).length);
});

// The archive commentary is the part a buyer actually reads, so it must exist in every locale —
// not just fall back through the i18n chain — and must reach the page.
test('works: every case carries a three-part commentary in all six locales', async () => {
  const works = require('../src/data/works.json');
  const parts = ['subject', 'craft', 'commission'];
  for (const locale of i18n.SUPPORTED) {
    const dict = i18n.dictionary(locale);
    assert.ok(dict.works.detailHeading, `${locale} commentary heading missing`);
    for (const work of works) {
      const detail = dict.works.items[work.id].detail;
      assert.ok(detail, `${locale}/${work.id} has no commentary`);
      for (const part of parts) {
        assert.ok(detail[part] && detail[part].trim().length >= 40, `${locale}/${work.id}.${part} is missing or too thin`);
      }
    }
    const page = await (await fetch(`${origin()}/${locale}/works`)).text();
    assert.equal((page.match(/class="work-detail"/g) || []).length, works.length, `${locale} works page is missing commentary blocks`);
    assert.ok(page.includes(dict.works.detailHeading), `${locale} commentary heading not rendered`);
    assert.ok(page.includes(dict.works.detailLabels.commission), `${locale} commission section label not rendered`);
  }
  const home = await (await fetch(`${origin()}/zh-CN`)).text();
  assert.equal((home.match(/class="work-detail"/g) || []).length, 0, 'the home teaser should stay compact');
});

// EJS escapes the five XML characters on the way out, so a dictionary string containing an
// apostrophe (fr "Lire l'analyse") never appears in the HTML in its raw form.
const unescapeHtml = (value) =>
  value
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

// The teaser photo is the only way into the commentary, so it has to be a real anchor (works with
// JS off) and the archive card it points at has to carry the matching id.
test('works: a teaser photo links into that work\'s commentary on the archive page', async () => {
  const works = require('../src/data/works.json');
  const teaserIds = works.slice(0, 4).map((work) => work.id);

  for (const locale of i18n.SUPPORTED) {
    const dict = i18n.dictionary(locale);
    const home = await (await fetch(`${origin()}/${locale}`)).text();
    const hrefs = [...home.matchAll(/class="work-art-link" href="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(hrefs.length, 4, `${locale} teaser should link all four photos`);
    assert.deepEqual(
      hrefs,
      teaserIds.map((id) => `/${locale}/works#${id}-detail`),
      `${locale} teaser links should point at each work's own commentary block`
    );
    for (const id of teaserIds) {
      assert.ok(
        home.includes(`href="/${locale}/works#${id}-detail" aria-label="`),
        `${locale} teaser link for ${id} needs a localized accessible name`
      );
    }
    assert.ok(unescapeHtml(home).includes(dict.works.openDetail), `${locale} teaser entry label missing`);

    const archive = await (await fetch(`${origin()}/${locale}/works`)).text();
    for (const work of works) {
      assert.ok(
        archive.includes(`<div class="work-detail" id="${work.id}-detail">`),
        `${locale} archive commentary ${work.id} needs the id the teaser links to`
      );
    }
    assert.equal((archive.match(/class="work-art-link"/g) || []).length, 0, `${locale} archive photos should not link to themselves`);
  }
});

test('assistant: a sentence yields the motif, the size and a rendered drawing', () => {
  const result = assistant.chat({ message: '画一张 60×90 的菊花小鸟，送给德国客户', lang: 'zh-CN' });
  assert.equal(result.ok, true);
  assert.equal(result.motif, 'chrysanthemum-bird');
  assert.equal(result.artwork.cm.width, 60);
  assert.equal(result.artwork.cm.height, 90);
  assert.equal(result.artwork.mode, 'photo', 'the advisor should answer with a real archive photo');
  assert.match(result.artwork.photo.src, /^\/images\/works\/.+\.jpg$/);
  assert.ok(fs.existsSync(path.join(images.WORKS_ROOT, path.basename(result.artwork.photo.src))));
  assert.ok(result.artwork.photo.credit && result.artwork.photo.credit.license, 'the reference photo needs a credit');
  assert.ok(result.reply.includes('60×90'));
  assert.equal(result.quote.country, 'DE');
  assert.ok(result.quote.totalCny > 0);
  assert.ok(result.links.custom.includes('/zh-CN/custom?'));
});

test('assistant: answers in the requested language and keeps the quote consistent', () => {
  const en = assistant.chat({ message: 'Draw a panda 30x40 in Spain', lang: 'en' });
  assert.equal(en.motif, 'panda-bamboo');
  assert.equal(en.quote.country, 'ES');
  assert.ok(en.reply.includes('30×40'));
  assert.match(en.quote.totalFormatted, /[€$¥]/);

  const direct = pricing.quote({ width: 30, height: 40, grade: 'AA', theme: 'floral', framing: 'museum', quantity: 1, country: 'ES' });
  assert.equal(en.quote.totalCny, direct.lines.total, 'the advisor must use the same pricing model as the quote page');

  const fr = assistant.chat({ message: 'Combien coûte un paysage 45x60 ?', lang: 'fr' });
  assert.equal(fr.intent, 'price');
  assert.equal(fr.motif, 'huangshan');
  assert.equal(fr.artwork.cm.width, 45);
});

test('assistant: tracking questions reuse logistics and skip the drawing', () => {
  const result = assistant.chat({ message: '我的包裹到哪了 WSA-2026-8842', lang: 'zh-CN' });
  assert.equal(result.intent, 'tracking');
  assert.equal(result.shipment.status, 'in_transit');
  assert.equal(result.artwork, null);
  assert.equal(result.quote, undefined);

  const missing = assistant.chat({ message: 'where is WSA-2026-0001', lang: 'en' });
  assert.equal(missing.intent, 'tracking');
  assert.equal(missing.artwork, null);
});

test('assistant: understands Japanese and Korean sentences', () => {
  const ja = assistant.chat({ message: '菊と小鳥、60×90cm、ドイツ向けの見積は？', lang: 'ja' });
  assert.equal(ja.ok, true);
  assert.equal(ja.intent, 'price');
  assert.equal(ja.motif, 'chrysanthemum-bird');
  assert.equal(ja.quote.country, 'DE');
  assert.equal(ja.artwork.mode, 'photo');
  assert.ok(ja.reply.includes('60×90'), ja.reply);

  const ko = assistant.chat({ message: '국화와 새 60×90, 독일 가격은?', lang: 'ko' });
  assert.equal(ko.ok, true);
  assert.equal(ko.intent, 'price');
  assert.equal(ko.motif, 'chrysanthemum-bird');
  assert.equal(ko.quote.country, 'DE');
  assert.match(ko.quote.totalFormatted, /[₩¥]/);
  // JPY/KRW must be converted from CNY, not printed 1:1.
  assert.match(ja.quote.totalFormatted, /￥[\d,]{6,}/, ja.quote.totalFormatted);
  assert.match(ko.quote.totalFormatted, /₩[\d,]{6,}/, ko.quote.totalFormatted);
});

test('assistant: refuses empty input, caps the input and never echoes markup', () => {
  const empty = assistant.chat({ message: '   ', lang: 'en' });
  assert.equal(empty.ok, false);
  assert.equal(empty.status, 400);
  assert.equal(empty.error, 'assistant.errors.empty');

  const hostile = assistant.chat({ message: '<img src=x onerror=alert(1)> 画熊猫', lang: 'en' });
  assert.equal(hostile.ok, true);
  assert.ok(!hostile.reply.includes('<img'));
  assert.ok(!JSON.stringify(hostile.artwork).includes('onerror'));
  assert.equal(assistant.clampMessage('a'.repeat(900)).length, assistant.MAX_INPUT);
});

// The model pass is optional infrastructure, so it is pinned from both sides: inert when no key is
// configured, and unable to move anything that is not one of the four parameters.
test('advisor llm: inert without a key, so the rule engine still answers alone', async () => {
  assert.equal(advisorLlm.enabled({}), false);
  assert.equal(advisorLlm.enabled({ ASSISTANT_LLM_API_KEY: 'sk-test' }), true);

  const defaults = advisorLlm.config({});
  assert.equal(defaults.baseUrl, 'https://api.openai.com/v1');
  assert.equal(defaults.model, 'gpt-4o-mini');
  assert.ok(defaults.timeoutMs > 0 && defaults.timeoutMs < 60000, 'the timeout must stay under a serverless wall clock');

  // No key means no socket: extract() short-circuits, and advise() is byte-identical to chat().
  const never = async () => {
    throw new Error('a network call was attempted without a key');
  };
  assert.equal(await advisorLlm.extract({ text: 'hi', locale: 'en', motifs: ['logo'], intents: ['draw'], countries: ['DE'], env: {}, fetchImpl: never }), null);
  assert.deepEqual(await assistant.advise({ message: '画一张 60×90 的菊花小鸟，送给德国客户', lang: 'zh-CN' }), assistant.chat({ message: '画一张 60×90 的菊花小鸟，送给德国客户', lang: 'zh-CN' }));
  assert.deepEqual(await assistant.advise({ message: '   ', lang: 'en' }), { ok: false, status: 400, error: 'assistant.errors.empty', lang: 'en' });
});

const ALLOWED = {
  motifs: Object.keys(assistant.MOTIF_THEME),
  intents: assistant.INTENT_IDS,
  countries: pricing.listCountries().map((entry) => entry.code),
};

test('advisor llm: the model payload is validated and its numbers are thrown away', () => {
  const good = advisorLlm.parseResponse('{"motif":"apsara","size":{"width":70,"height":90},"country":"jp","quantity":12,"intent":"price"}', ALLOWED);
  assert.deepEqual(good, { motif: 'apsara', size: { width: 70, height: 90 }, country: 'JP', quantity: 12, intent: 'price' });

  // Everything that is not one of the four parameters — including an invented price — never reaches the engine.
  assert.deepEqual(
    advisorLlm.parseResponse('{"motif":"panda-bamboo","price":9.9,"quote":{"totalCny":1},"reply":"sure","transitDays":3}', ALLOWED),
    { motif: 'panda-bamboo' }
  );

  assert.deepEqual(advisorLlm.parseResponse('{"motif":"dragon-phoenix","country":"ZZ","size":{"width":900,"height":90},"quantity":500,"intent":"tracking"}', ALLOWED), null);
  assert.deepEqual(advisorLlm.parseResponse('{"size":{"width":4,"height":60}}', ALLOWED), null, 'sides below 10 cm are not makeable');
  assert.deepEqual(advisorLlm.parseResponse('{not json at all', ALLOWED), null);
  assert.deepEqual(advisorLlm.parseResponse(null, ALLOWED), null);

  // Smaller hosted models wrap the object in prose or a fence; the shapes still have to land.
  assert.deepEqual(advisorLlm.parseResponse('```json\n{"motif":"horse"}\n```', ALLOWED), { motif: 'horse' });
  assert.deepEqual(advisorLlm.parseResponse('Sure! {"intent":"gift","quantity":3} hope that helps', ALLOWED), { intent: 'gift', quantity: 3 });
});

test('advisor llm: the request is a chat/completions call carrying only the sentence and the lists', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, init });
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"motif":"huangshan","size":{"width":90,"height":50},"country":"FR","intent":"price"}' } }] }),
    };
  };

  const hints = await advisorLlm.extract({
    text: '想要一张黄山云海，90×50，发法国',
    locale: 'zh-CN',
    motifs: ALLOWED.motifs,
    intents: ALLOWED.intents,
    countries: ALLOWED.countries,
    env: { ASSISTANT_LLM_API_KEY: 'sk-test', ASSISTANT_LLM_MODEL: 'some-model' },
    fetchImpl,
  });

  assert.deepEqual(hints, { motif: 'huangshan', size: { width: 90, height: 50 }, country: 'FR', intent: 'price' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(seen[0].init.method, 'POST');
  assert.equal(seen[0].init.headers.Authorization, 'Bearer sk-test');
  const sent = JSON.parse(seen[0].init.body);
  assert.equal(sent.model, 'some-model');
  assert.equal(sent.response_format.type, 'json_object');
  assert.equal(sent.temperature, 0);
  assert.equal(sent.messages[0].role, 'system');
  assert.ok(sent.messages[0].content.includes('Never produce prices'));
  assert.ok(sent.messages[1].content.includes('想要一张黄山云海'), 'the sentence itself is what the model is asked about');

  const refused = await advisorLlm.extract({
    text: 'hi',
    locale: 'en',
    motifs: ALLOWED.motifs,
    intents: ALLOWED.intents,
    countries: ALLOWED.countries,
    env: { ASSISTANT_LLM_API_KEY: 'sk-test' },
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }),
  }).catch((err) => err);
  assert.equal(refused.name, 'AdvisorHttpStatus', 'a provider outage has to surface as an error the caller can swallow');
});

test('advisor llm: hints retune the local pipeline, and a failing model falls back silently', async () => {
  const message = '帮我画张熊猫';
  const hinted = assistant.chat({ message, lang: 'zh-CN', hints: { motif: 'apsara', size: { width: 80, height: 60 }, country: 'JP', quantity: 10 } });
  const direct = pricing.quote({ width: 80, height: 60, grade: 'AA', theme: 'figure', framing: 'museum', quantity: 10, country: 'JP' });
  assert.equal(hinted.motif, 'apsara');
  assert.equal(hinted.quote.country, 'JP');
  assert.equal(hinted.quote.totalCny, direct.lines.total, 'the price still comes from pricing.js, never from the model');
  assert.equal(hinted.links.custom.includes('theme=figure'), true);

  // A tracking answer may not be claimed by the model without the literal number in the sentence.
  assert.equal(assistant.chat({ message: '我的包裹到哪了', lang: 'zh-CN', hints: { intent: 'gift' } }).intent, 'gift');
  assert.equal(assistant.chat({ message: '我的包裹到哪了 WSA-2026-8842', lang: 'zh-CN', hints: { intent: 'gift' } }).intent, 'tracking');

  const key = process.env.ASSISTANT_LLM_API_KEY;
  const original = advisorLlm.extract;
  const warnings = [];
  const warn = console.warn;
  process.env.ASSISTANT_LLM_API_KEY = 'sk-test';
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    advisorLlm.extract = async () => {
      throw new Error('model down');
    };
    const fallen = await assistant.advise({ message, lang: 'zh-CN' });
    assert.deepEqual(fallen, assistant.chat({ message, lang: 'zh-CN' }), 'the visitor still gets the rule-engine answer');
    assert.equal(fallen.ok, true);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /model pass skipped/);

    advisorLlm.extract = async () => ({ motif: 'huangshan' });
    assert.equal((await assistant.advise({ message, lang: 'zh-CN' })).motif, 'huangshan');
  } finally {
    advisorLlm.extract = original;
    console.warn = warn;
    if (key === undefined) delete process.env.ASSISTANT_LLM_API_KEY;
    else process.env.ASSISTANT_LLM_API_KEY = key;
  }
});

test('http: the AI advisor endpoint and the embedded widget work in every language', async () => {
  const response = await fetch(`${origin()}/api/v1/assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '¿Cuánto cuesta un panda 60x90?', lang: 'es' }),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.motif, 'panda-bamboo');
  assert.equal(body.artwork.mode, 'photo');
  assert.match(body.artwork.photo.src, /^\/images\/works\/.+\.jpg$/);
  assert.ok(body.reply.includes('60×90'));

  const viaGet = await (await fetch(`${origin()}/api/v1/assistant/chat?q=hello&lang=en`)).json();
  assert.equal(viaGet.ok, true);
  assert.equal(viaGet.lang, 'en');

  const blank = await fetch(`${origin()}/api/v1/assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '', lang: 'en' }),
  });
  assert.equal(blank.status, 400);

  for (const locale of i18n.SUPPORTED) {
    const page = await (await fetch(`${origin()}/${locale}/works`)).text();
    assert.ok(page.includes('id="ai-widget"'), `${locale} page is missing the advisor widget`);
    assert.ok(page.includes('/js/assistant.js'), `${locale} page is missing the advisor script`);
    assert.ok(page.includes('data-endpoint="/api/v1/assistant/chat"'), `${locale} widget endpoint missing`);
    const widgetAt = page.indexOf('id="ai-widget"');
    const mainAt = page.indexOf('<main');
    assert.ok(widgetAt > 0 && widgetAt < mainAt, `${locale} advisor should live in the header, not the footer`);
  }
});

test('http: the advisor deep-link pre-fills the quote form', async () => {
  const advice = await (await fetch(`${origin()}/api/v1/assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '60×90 山水油画风格，送法国客户', lang: 'zh-CN' }),
  })).json();

  const page = await fetch(`${origin()}${advice.links.custom}`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('value="60"'), 'width should be pre-filled from the advisor link');
  assert.ok(html.includes('value="90"'), 'height should be pre-filled from the advisor link');
  assert.match(html, /<option value="landscape" selected>/, 'theme should be pre-selected');
  assert.match(html, /<option value="FR" selected>/, 'destination country should be pre-selected');
});

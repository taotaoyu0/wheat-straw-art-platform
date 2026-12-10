const path = require('path');
const express = require('express');

const i18n = require('./src/i18n');
const { strawPanel, sparkline } = require('./src/art');
const images = require('./src/images');
const works = require('./src/data/works.json');
const countryData = require('./src/data/countries.json');
const pricing = require('./src/services/pricing');
const logistics = require('./src/services/logistics');
const orderService = require('./src/services/orders');
const accounts = require('./src/services/accounts');
const assistant = require('./src/services/assistant');
const throttle = require('./src/services/throttle');

const LOCALE_COOKIE = 'wsa_locale';
const app = express();

app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: false }));
// ---------------------------------------------------------------- Cross-origin access
// A third-party front end (a Next.js app driving the tracking page, say) has to pass a preflight before
// its browser may send the real request. Hand-written rather than pulled from the `cors` package,
// because this project keeps two runtime dependencies and no build step.
//
// API_CORS_ORIGINS is a comma-separated allow-list. Unset means no CORS headers at all, which is today's
// behaviour: the API stays same-origin and a stranger's page cannot read it. Set the variable to the one
// origin you are integrating and nothing else changes.
//
// Credentials are never granted. The auth cookies are SameSite=Lax and stay same-origin, so a cross-site
// page cannot borrow a visitor's session no matter what this list contains.
const CORS_ALLOW = String(process.env.API_CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim().toLowerCase())
  .filter(Boolean);

function allowedOrigin(req) {
  const header = String(req.headers.origin || '');
  if (!header) return null;
  const wanted = header.toLowerCase();
  if (CORS_ALLOW.includes('*') || CORS_ALLOW.includes(wanted)) return header;
  return null;
}

app.use('/api', (req, res, next) => {
  const origin = allowedOrigin(req);
  if (!origin) {
    // Answer an unwanted preflight here instead of letting it fall through: a 404 HTML page makes the
    // browser report "CORS", which reads like a broken server rather than a refused origin.
    if (req.method === 'OPTIONS') return res.status(403).json({ ok: false, error: 'common.invalidRequest' });
    return next();
  }
  // Reflecting per-Origin means a cached response must never be reused across origins. Vercel serves
  // /api/** through its CDN, so Vary is load-bearing here, not decoration.
  res.set('Access-Control-Allow-Origin', origin);
  res.vary('Origin');
  // Without this the client's fetch cannot read Retry-After cross-origin, and 429 handling dies quietly.
  res.set('Access-Control-Expose-Headers', 'Retry-After');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Accept, X-CSRF-Token');
    res.set('Access-Control-Max-Age', '600');
    return res.status(204).end();
  }
  return next();
});
// The archive photographs are unlicensed demo material, so the files themselves must not be
// indexable. Vercel serves public/** from its CDN without ever entering Express, which means
// robots.txt is the operative control there and this header only covers local and self-hosted
// runs (Render / Railway, per the README) — keep both, they are not interchangeable.
app.use('/images/works', (req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex');
  return next();
});
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

// The generated straw panel is static per work, but the photo lookup re-runs on every request so
// dropping a file into public/images/works shows up without restarting the server.
const baseWorks = works.map((work) => ({ ...work, art: strawPanel(work.id, { alt: work.id, motif: work.motif }) }));
const galleryWorks = () => baseWorks.map((work) => ({ ...work, artInfo: images.resolveArt(work) }));

// The archive page is a 3-column CSS masonry; with unbreakable cards the browser can leave a tall
// hole under one column. This order was measured to keep the columns level at 1440/1024/860 px.
const GALLERY_ORDER = ['scroll', 'harvest', 'exhibition', 'lingtai', 'baili', 'qingming', 'wushan', 'peacock'];
function orderedGallery() {
  const list = galleryWorks();
  const byId = new Map(list.map((work) => [work.id, work]));
  const head = GALLERY_ORDER.map((id) => byId.get(id)).filter(Boolean);
  const tail = list.filter((work) => !GALLERY_ORDER.includes(work.id));
  return head.concat(tail);
}

function readBody(req) {
  return { ...req.query, ...req.body };
}

function parseQuoteInput(source) {
  return {
    width: source.width,
    height: source.height,
    grade: String(source.grade || '').toUpperCase(),
    theme: String(source.theme || '').toLowerCase(),
    framing: String(source.framing || '').toLowerCase(),
    quantity: source.quantity,
    country: String(source.country || '').toUpperCase(),
    rush: source.rush === true || String(source.rush || '').toLowerCase() === 'true' || source.rush === 'on',
    notes: source.notes,
  };
}

function resolveLocale(segment) {
  if (!segment) return null;
  const wanted = segment.toLowerCase();
  return (
    i18n.SUPPORTED.find((code) => code.toLowerCase() === wanted) ||
    i18n.SUPPORTED.find((code) => code.toLowerCase().split('-')[0] === wanted.split('-')[0]) ||
    null
  );
}

// Locale-prefixed routing (/en/track, /zh-CN/…). The prefix is stripped so the route table below
// stays locale-free; an unknown prefix simply does not match any route and ends up on the 404 page.
app.use((req, res, next) => {
  const [head, ...rest] = req.path.split('/').filter(Boolean);
  const locale = resolveLocale(head);
  req.hasLocale = Boolean(locale);
  res.locals.lang = locale || i18n.DEFAULT_LOCALE;
  res.locals.basePath = `/${rest.join('/')}`.replace(/\/$/, '') || '/';
  res.locals.query = req.query;
  if (locale) {
    res.locals.L = i18n.dictionary(locale);
    res.locals.localeTag = res.locals.L.meta.localeTag;
    res.locals.t = (key, vars) => i18n.translate(locale, key, vars);
    res.locals.money = (amountCny, currency) => i18n.formatMoney(amountCny, currency || res.locals.L.meta.currencyPrimary, locale);
    res.locals.cny = (amount) => i18n.formatMoney(amount, 'CNY', locale);
    res.locals.formatDate = (value) => i18n.formatDate(value, locale);
    res.locals.formatDateTime = (value) => i18n.formatDateTime(value, locale);
    res.locals.formatNumber = (value, options) => i18n.formatNumber(value, locale, options);
    res.locals.countryName = (country) => i18n.countryName(country, locale);
    res.cookie(LOCALE_COOKIE, locale, { maxAge: 365 * 24 * 3600 * 1000, sameSite: 'lax' });

    const searchIndex = req.originalUrl.indexOf('?');
    req.url = `${res.locals.basePath}${searchIndex >= 0 ? req.originalUrl.slice(searchIndex) : ''}`;
  }
  return next();
});

// Locals that do not depend on a locale being present in the URL, so the 404 page can render too.
app.use((req, res, next) => {
  if (!res.locals.L) {
    const fromCookie = (req.headers.cookie || '').match(new RegExp(`${LOCALE_COOKIE}=([^;]+)`));
    const candidate = fromCookie ? decodeURIComponent(fromCookie[1]) : null;
    const fallback = resolveLocale(candidate) || i18n.detectLocale(req.headers['accept-language']);
    res.locals.lang = fallback;
    res.locals.L = i18n.dictionary(fallback);
    res.locals.localeTag = res.locals.L.meta.localeTag;
    res.locals.t = (key, vars) => i18n.translate(fallback, key, vars);
    res.locals.formatDate = (value) => i18n.formatDate(value, fallback);
  }
  res.locals.locales = i18n.SUPPORTED.map((code) => ({ code, name: i18n.dictionary(code).meta.localeName }));
  res.locals.langLink = (code) => {
    const search = new URLSearchParams(req.query).toString();
    return `/${code}${res.locals.basePath || '/'}${search ? `?${search}` : ''}`.replace(/\/$/, '') || `/${code}`;
  };
  res.locals.countries = pricing.listCountries();
  res.locals.demoNumbers = logistics.demoNumbers;
  res.locals.sparkline = sparkline;
  // Backdrop slideshow: the archive photos themselves, slowly cross-faded behind a dark veil.
  res.locals.backdrops = galleryWorks()
    .slice(0, 6)
    .map((work) => work.artInfo.src);
  return next();
});

app.get('/', (req, res) => {
  if (req.hasLocale) {
    const preview = logistics.track('WSA-2026-8842', res.locals.lang).shipment;
    const previewSteps = preview.timeline
      .slice(0, 6)
      .map((event) => [event.key, event.at, event.done ? (event.current ? 'is-current' : 'is-done') : 'is-pending']);
    const works = galleryWorks();
    // The AI demo card leads with a real archive photo, matching the photo the advisor itself returns.
    const aiSample = works.find((work) => work.id === 'peacock') || works[0];
    return res.render('home', {
      works,
      aiSample,
      aiQuote: pricing.quote({ width: 60, height: 90, grade: 'AA', theme: 'floral', framing: 'museum', quantity: 1, country: 'DE' }),
      previewSteps,
      previewEta: preview.eta,
    });
  }
  const fromCookie = (req.headers.cookie || '').match(new RegExp(`${LOCALE_COOKIE}=([^;]+)`));
  const candidate = fromCookie ? decodeURIComponent(fromCookie[1]) : null;
  const lang = resolveLocale(candidate) || i18n.detectLocale(req.headers['accept-language']);
  return res.redirect(302, `/${lang}`);
});

app.get('/works', (req, res) => res.render('works', { works: orderedGallery() }));

const CUSTOM_DEFAULTS = { width: 45, height: 60, grade: 'AA', theme: 'floral', framing: 'museum', quantity: 1, country: 'DE', rush: false, notes: '' };

// The AI advisor links here with its parameters in the query string, so the form has to honour
// them — otherwise "带参数去询价" would land on an empty default form.
function customFormFromQuery(query) {
  const form = { ...CUSTOM_DEFAULTS };
  const width = Number(query.width);
  const height = Number(query.height);
  const quantity = Number(query.quantity);
  if (Number.isFinite(width) && width >= pricing.LIMITS.minSide && width <= pricing.LIMITS.maxSide) form.width = Math.round(width);
  if (Number.isFinite(height) && height >= pricing.LIMITS.minSide && height <= pricing.LIMITS.maxSide) form.height = Math.round(height);
  if (Number.isFinite(quantity) && quantity >= pricing.LIMITS.minQty && quantity <= pricing.LIMITS.maxQty) form.quantity = Math.round(quantity);
  if (pricing.GRADE_RATE[String(query.grade || '').toUpperCase()]) form.grade = String(query.grade).toUpperCase();
  if (pricing.THEME_FACTOR[String(query.theme || '').toLowerCase()]) form.theme = String(query.theme).toLowerCase();
  if (Object.prototype.hasOwnProperty.call(pricing.FRAMING_COST, String(query.framing || '').toLowerCase())) form.framing = String(query.framing).toLowerCase();
  if (pricing.country(query.country)) form.country = String(query.country).toUpperCase();
  if (String(query.rush || '').toLowerCase() === 'true') form.rush = true;
  return form;
}

app.get('/custom', (req, res) => res.render('custom', { form: customFormFromQuery(req.query), errors: [] }));

app.post('/custom', (req, res) => {
  const form = parseQuoteInput(readBody(req));
  const estimate = pricing.quote(form);
  if (!estimate.ok) return res.status(422).render('custom', { form, errors: estimate.errors });

  const created = orderService.createOrder(form);
  if (!created.ok) return res.status(422).render('custom', { form, errors: created.errors });
  return res.redirect(303, `/${res.locals.lang}/order/${created.order.trackingNo}`);
});

app.get('/order/:no', (req, res) => {
  const record = orderService.getOrder(req.params.no);
  if (!record) {
    return res.status(404).render('notfound', { title: res.locals.t('common.notFoundTitle'), message: res.locals.t('logistics.errors.notFound') });
  }
  return res.render('order', { record, shipment: logistics.track(record.trackingNo, res.locals.lang).shipment });
});

app.get('/track', (req, res) => {
  const raw = String(req.query.no || '').trim();
  let shipment = null;
  let errorKey = null;
  if (raw) {
    const result = logistics.track(raw, res.locals.lang);
    if (result.ok) shipment = result.shipment;
    else errorKey = result.errorKey;
  }
  return res.render('track', { query: raw, shipment, errorKey });
});

app.get('/logistics', (req, res) => res.redirect(302, `/${res.locals.lang}/track`));

// ---------------------------------------------------------------- API
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'wheat-straw-art-platform',
    time: new Date().toISOString(),
    locales: i18n.SUPPORTED,
    defaultLocale: i18n.DEFAULT_LOCALE,
    trackingPattern: logistics.TRACKING_PATTERN,
    demoNumbers: logistics.demoNumbers,
  });
});

app.get('/api/v1/countries', (req, res) => {
  const lang = resolveLocale(req.query.lang) || i18n.DEFAULT_LOCALE;
  res.json({
    origin: { city: countryData.originCity, country: 'CN' },
    count: pricing.listCountries().length,
    countries: pricing.listCountries().map((country) => ({ ...country, displayName: i18n.countryName(country, lang) })),
    fx: pricing.FX,
  });
});

// ---------------------------------------------------------------- Request guard
// The business endpoints stay anonymous — quoting and tracking must work without an account. What
// they do not get is an unlimited run at the server: refusals are counted per visitor and per
// endpoint group, and any accepted call clears that visitor's window.
//
// 20 refusals in 5 minutes is deliberately above what the live quote preview can generate by itself:
// it posts half-typed sizes on every debounced keystroke, and a size under 10 cm is a 422. A ceiling
// near the number of keystrokes a form takes would lock out the form, so the guard is sized for
// "nobody produces twenty refusals in a row without a single success" instead of "a visitor never
// mistypes". Clearing on success is what makes that safe.
//
// Only 4xx counts. A 5xx is this server's fault and must not be charged to the visitor.
const API_RATE = throttle.createThrottle({ windowMs: 5 * 60 * 1000, max: 20 });

// A best-guess visitor identity. On a hosted runtime the forwarded header is the only chain
// available, and it can be spoofed — this limits casual abuse, not a determined one.
function throttleKey(req) {
  return String(req.headers['x-forwarded-for'] || req.ip || req.socket.remoteAddress || 'anon').split(',')[0].trim();
}

function rateLimit(scope) {
  return (req, res, next) => {
    const key = `${scope}:${throttleKey(req)}`;
    const gate = API_RATE.blocked(key);
    if (gate.blocked) {
      res.set('Retry-After', String(Math.ceil(gate.retryAfterMs / 1000)));
      return res.status(429).json({ ok: false, error: 'common.rateLimited', retryAfterMs: gate.retryAfterMs });
    }
    res.on('finish', () => {
      if (res.statusCode >= 400 && res.statusCode < 500) API_RATE.noteFailure(key);
      else if (res.statusCode < 400) API_RATE.clearFailures(key);
    });
    return next();
  };
}

app.get('/api/v1/quote', rateLimit('quote'), (req, res) => {
  const result = pricing.quote(parseQuoteInput(req.query));
  return res.status(result.ok ? 200 : 422).json(result.ok ? { ok: true, ...result } : { ok: false, errors: result.errors });
});

app.post('/api/v1/quote', rateLimit('quote'), (req, res) => {
  const result = pricing.quote(parseQuoteInput(req.body || {}));
  return res.status(result.ok ? 200 : 422).json(result.ok ? { ok: true, ...result } : { ok: false, errors: result.errors });
});

app.post('/api/v1/orders', rateLimit('orders'), (req, res) => {
  const created = orderService.createOrder(parseQuoteInput(req.body || {}));
  if (!created.ok) return res.status(422).json({ ok: false, errors: created.errors });
  return res.status(201).json({ ok: true, order: created.order, trackingUrl: `/api/v1/track/${created.order.trackingNo}` });
});

app.get('/api/v1/track/:no', rateLimit('track'), (req, res) => {
  const lang = resolveLocale(req.query.lang) || i18n.DEFAULT_LOCALE;
  const result = logistics.track(req.params.no, lang);
  if (!result.ok) {
    return res.status(result.errorKey === 'logistics.errors.invalidFormat' ? 422 : 400).json({ ok: false, error: result.errorKey, trackingNo: result.trackingNo || null });
  }
  return res.json({ ok: true, shipment: result.shipment });
});

app.post('/api/v1/track', rateLimit('track'), (req, res) => {
  const numbers = Array.isArray((req.body || {}).numbers) ? req.body.numbers : [];
  if (!numbers.length) return res.status(400).json({ ok: false, error: 'logistics.errors.empty', results: [] });
  const lang = resolveLocale(req.body.lang) || i18n.DEFAULT_LOCALE;
  const results = logistics.trackMany(numbers, lang);
  return res.json({
    ok: true,
    requested: numbers.length,
    returned: results.filter((entry) => entry.result.ok).length,
    results: results.map((entry) => ({ input: entry.input, ok: entry.result.ok, shipment: entry.result.shipment || null, error: entry.result.errorKey || null })),
  });
});

// ---------------------------------------------------------------- AI advisor
// One sentence in → a real archive reference + a reference quote. The drawing comes from
// src/art.js and the numbers from src/services/pricing.js, so the widget, the quote page and
// the API never disagree. Stateless on purpose: nothing is stored. assistant.advise() runs the
// keyword engine and, only when ASSISTANT_LLM_API_KEY is set, one extra model pass that may
// correct the extracted motif/size/country/quantity before the same local pipeline prices it.
app.post('/api/v1/assistant/chat', rateLimit('assistant'), async (req, res) => {
  const body = req.body || {};
  const lang = resolveLocale(body.lang) || resolveLocale(req.query.lang) || i18n.DEFAULT_LOCALE;
  const result = await assistant.advise({ message: body.message, lang });
  return res.status(result.ok ? 200 : result.status || 400).json(result);
});

// GET mirror so the advisor can be tried with curl like the other demo endpoints.
app.get('/api/v1/assistant/chat', rateLimit('assistant'), async (req, res) => {
  const lang = resolveLocale(req.query.lang) || i18n.DEFAULT_LOCALE;
  const result = await assistant.advise({ message: req.query.q, lang });
  return res.status(result.ok ? 200 : result.status || 400).json(result);
});

// ---------------------------------------------------------------- Buyer accounts
// Login / sign-up for the header panel, backed by the in-memory store in
// src/services/accounts.js: no database, so a restart clears every account and the panel keeps
// telling visitors not to type a real password. Failures answer with a localized error key and the
// field it belongs to — never with prose — so the browser renders the visitor's own language.
const SESSION_COOKIE = 'wsa_session';
const CSRF_COOKIE = 'wsa_csrf';
const CSRF_HEADER = 'x-csrf-token';

function readCookie(req, name) {
  const hit = String(req.headers.cookie || '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}

// Behind Vercel the TLS termination is upstream, so the forwarded proto is what decides whether the
// cookie may carry Secure.
function wantsSecure(req) {
  return req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

function sessionCookieOptions(req) {
  return { httpOnly: true, sameSite: 'lax', path: '/', secure: wantsSecure(req), maxAge: accounts.SESSION_TTL_MS };
}

function rejectCsrf(req) {
  return accounts.checkCsrf(String(req.get(CSRF_HEADER) || ''), readCookie(req, CSRF_COOKIE))
    ? null
    : { ok: false, status: 403, error: 'account.errors.csrf' };
}

function accountReply(res, result) {
  if (!result.ok) return res.status(result.status || 400).json({ ok: false, error: result.error, field: result.field || null });
  return result;
}

app.get('/api/v1/auth/csrf', (req, res) => {
  const token = accounts.issueCsrf();
  // Readable on purpose: the double-submit pattern needs the page to echo it back in a header.
  res.cookie(CSRF_COOKIE, token, { sameSite: 'lax', path: '/', secure: wantsSecure(req), maxAge: accounts.CSRF_TTL_MS });
  return res.json({ ok: true, token });
});

async function credentialsRoute(req, res, action) {
  const guard = rejectCsrf(req);
  if (guard) return res.status(guard.status).json({ ok: false, error: guard.error, field: null });

  const body = req.body || {};
  const confirm = typeof body.confirm === 'string' ? body.confirm : null;
  if (action === 'register' && confirm !== null && confirm !== String(body.password == null ? '' : body.password)) {
    return res.status(400).json({ ok: false, error: 'account.errors.match', field: 'confirm' });
  }

  let result;
  try {
    result = await accounts[action]({ email: body.email, password: body.password, key: throttleKey(req) });
  } catch (err) {
    console.error('[accounts] hash failed:', err && err.message);
    return res.status(503).json({ ok: false, error: 'account.errors.server', field: null });
  }

  const replied = accountReply(res, result);
  if (replied === result) {
    const token = accounts.attachSession(result.user.email);
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions(req));
    return res.json({ ok: true, user: result.user, signedInAt: new Date().toISOString() });
  }
  return replied;
}

app.post('/api/v1/auth/register', (req, res) => credentialsRoute(req, res, 'register'));
app.post('/api/v1/auth/login', (req, res) => credentialsRoute(req, res, 'login'));

app.post('/api/v1/auth/logout', (req, res) => {
  const guard = rejectCsrf(req);
  if (guard) return res.status(guard.status).json({ ok: false, error: guard.error, field: null });
  accounts.dropSession(readCookie(req, SESSION_COOKIE));
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  return res.json({ ok: true, signedOut: true });
});

app.get('/api/v1/auth/session', (req, res) => {
  const user = accounts.readSession(readCookie(req, SESSION_COOKIE));
  return res.json({ ok: true, signedIn: Boolean(user), user: user ? { email: user.email } : null });
});

app.use((req, res) => {
  res.status(404).render('notfound', { title: res.locals.t('common.notFoundTitle'), message: res.locals.t('common.notFoundText') });
});

// body-parser errors land here as well, and they already carry their own status: 413 for a body over
// the express.json limit, 400 for JSON that does not parse. Reporting those as 500 told the caller the
// request was fine and the platform broke, which is the wrong advice and hides the one case where the
// visitor can fix it themselves. The libraries disagree on the field name, so read both.
//
// err.message never reaches the client - it can name a parse position, a path or a driver - it stays
// in the server log, and the response carries a key the six dictionaries can render.
function clientFailure(status) {
  if (status === 413) return 'common.tooLarge';
  return 'common.invalidRequest';
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = Number(err.status || err.statusCode);
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return res.status(status).json({ ok: false, error: clientFailure(status) });
  }
  console.error('[platform] request failed:', err);
  return res.status(500).json({ ok: false, error: 'common.serverError' });
});

function start(port, attemptsLeft = 8) {
  const server = app.listen(port, () => {
    console.log(`麦秆画跨境定制平台 / Wheat straw art platform → http://localhost:${port}`);
    console.log(`locales: ${i18n.SUPPORTED.join(', ')} · default ${i18n.DEFAULT_LOCALE}`);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      console.warn(`port ${port} busy, retrying on ${port + 1}`);
      start(port + 1, attemptsLeft - 1);
    } else {
      throw err;
    }
  });
  return server;
}

if (require.main === module) {
  start(Number.parseInt(process.env.PORT, 10) || 3000);
}

// Serverless runtimes (Vercel's Express preset included) expect the Express app itself as the
// module export. Helpers are attached as properties so `const { app, start } = require('./server')`
// keeps working for tests, scripts and the API entry.
module.exports = app;
module.exports.app = app;
module.exports.start = start;
module.exports.parseQuoteInput = parseQuoteInput;
module.exports.apiRate = API_RATE;
// The live array, so a test can open an origin without re-requiring the app under a different env.
module.exports.corsAllow = CORS_ALLOW;

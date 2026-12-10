// Buyer accounts for the header panel.
//
// Everything lives in this process: the demo has no database, so an account only outlives a single
// running server (and on Vercel, a single warm function instance). That is deliberate — see the
// 买家账号入口 section of the README — and it is why the panel keeps warning visitors not to type a
// real password.
//
// Passwords are salted with Node's own scrypt (crypto.scrypt) rather than a dependency, because this
// project has no build step and only two runtime deps. argon2id or bcrypt is still the production
// answer; a stored scrypt hash is not a reason to keep this store online.
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 };
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const MAX_ACCOUNTS = 500;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CSRF_TTL_MS = 60 * 60 * 1000;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 8;

const users = new Map(); // email -> { email, salt, hash, createdAt }
const sessions = new Map(); // token -> { email, expiresAt }
const csrfTokens = new Map(); // token -> expiresAt
const attempts = new Map(); // key -> { count, resetAt }

const now = () => Date.now();

function sweepExpired(at) {
  const stamp = at || now();
  for (const [token, session] of sessions) if (session.expiresAt <= stamp) sessions.delete(token);
  for (const [token, expiresAt] of csrfTokens) if (expiresAt <= stamp) csrfTokens.delete(token);
  for (const [key, entry] of attempts) if (entry.resetAt <= stamp) attempts.delete(key);
}

function normaliseEmail(value) {
  const email = String(value == null ? '' : value).trim().toLowerCase().slice(0, 254);
  return EMAIL_RE.test(email) ? email : null;
}

async function derive(password, salt) {
  const digest = await scrypt(Buffer.from(String(password), 'utf8'), Buffer.from(salt, 'hex'), SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: SCRYPT.maxmem,
  });
  return digest.toString('hex');
}

function safeEqualHex(a, b) {
  const left = Buffer.from(String(a || ''), 'hex');
  const right = Buffer.from(String(b || ''), 'hex');
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

// Only the failure paths are counted, so a busy visitor is never locked out by somebody else's
// typos on a different address. The key is the client's best-guess identity, not a trusted IP.
function blocked(key) {
  sweepExpired();
  const entry = attempts.get(key);
  if (!entry) return { blocked: false, remaining: RATE_MAX_ATTEMPTS };
  return { blocked: entry.count >= RATE_MAX_ATTEMPTS, remaining: Math.max(0, RATE_MAX_ATTEMPTS - entry.count), retryAfterMs: Math.max(0, entry.resetAt - now()) };
}

function noteFailure(key) {
  const stamp = now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt <= stamp) attempts.set(key, { count: 1, resetAt: stamp + RATE_WINDOW_MS });
  else entry.count += 1;
}

function clearFailures(key) {
  attempts.delete(key);
}

function validShape({ email, password }) {
  const clean = normaliseEmail(email);
  if (!clean) return { ok: false, status: 400, error: 'account.errors.email', field: 'email' };
  const secret = String(password == null ? '' : password);
  if (secret.length < MIN_PASSWORD) return { ok: false, status: 400, error: 'account.errors.password', field: 'password' };
  if (secret.length > MAX_PASSWORD) return { ok: false, status: 400, error: 'account.errors.password', field: 'password' };
  return { ok: true, email: clean, secret };
}

async function register({ email, password, key } = {}) {
  sweepExpired();
  const gate = blocked(`register:${key || 'anon'}`);
  if (gate.blocked) return { ok: false, status: 429, error: 'account.errors.rateLimited' };

  const shape = validShape({ email, password });
  if (!shape.ok) {
    if (shape.field === 'password') noteFailure(`register:${key || 'anon'}`);
    return shape;
  }
  if (users.has(shape.email)) {
    noteFailure(`register:${key || 'anon'}`);
    return { ok: false, status: 409, error: 'account.errors.emailTaken', field: 'email' };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await derive(shape.secret, salt);
  if (users.size >= MAX_ACCOUNTS) users.delete(users.keys().next().value);
  users.set(shape.email, { email: shape.email, salt, hash, createdAt: new Date().toISOString() });
  clearFailures(`register:${key || 'anon'}`);
  return { ok: true, user: { email: shape.email } };
}

async function login({ email, password, key } = {}) {
  sweepExpired();
  const gate = blocked(`login:${key || 'anon'}`);
  if (gate.blocked) return { ok: false, status: 429, error: 'account.errors.rateLimited', retryAfterMs: gate.retryAfterMs };

  const shape = validShape({ email, password });
  if (!shape.ok) return shape;

  const user = users.get(shape.email);
  // Compare against a real digest even when the address is unknown, so a missing account and a
  // wrong password cost about the same time and answer the same way.
  const salt = user ? user.salt : crypto.randomBytes(16).toString('hex');
  const candidate = await derive(shape.secret, salt);
  if (!user || !safeEqualHex(candidate, user.hash)) {
    noteFailure(`login:${key || 'anon'}`);
    return { ok: false, status: 401, error: 'account.errors.credentials' };
  }

  clearFailures(`login:${key || 'anon'}`);
  return { ok: true, user: { email: shape.email } };
}

function attachSession(email) {
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, { email, expiresAt: now() + SESSION_TTL_MS });
  return token;
}

function readSession(token) {
  sweepExpired();
  const session = token ? sessions.get(token) : null;
  if (!session) return null;
  const user = users.get(session.email);
  return user ? { email: user.email, createdAt: user.createdAt } : null;
}

function dropSession(token) {
  return token ? sessions.delete(token) : false;
}

function issueCsrf() {
  sweepExpired();
  const token = crypto.randomBytes(24).toString('base64url');
  csrfTokens.set(token, now() + CSRF_TTL_MS);
  return token;
}

// Tokens stay valid until they expire so one page load can submit more than once; the guard below
// pairs the header with the cookie, which is what keeps a cross-site form from carrying a usable
// token of its own.
function checkCsrf(headerToken, cookieToken) {
  if (!headerToken || !cookieToken || headerToken !== cookieToken) return false;
  sweepExpired();
  return csrfTokens.has(headerToken);
}

function stats() {
  return { accounts: users.size, sessions: sessions.size, csrf: csrfTokens.size, throttleKeys: attempts.size };
}

// Test seam only: the demo has no admin surface.
function reset() {
  users.clear();
  sessions.clear();
  csrfTokens.clear();
  attempts.clear();
}

module.exports = {
  register,
  login,
  attachSession,
  readSession,
  dropSession,
  issueCsrf,
  checkCsrf,
  normaliseEmail,
  blocked,
  noteFailure,
  clearFailures,
  sweepExpired,
  stats,
  reset,
  EMAIL_RE,
  MIN_PASSWORD,
  MAX_PASSWORD,
  MAX_ACCOUNTS,
  SESSION_TTL_MS,
  CSRF_TTL_MS,
  RATE_WINDOW_MS,
  RATE_MAX_ATTEMPTS,
};

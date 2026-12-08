const fs = require('fs');
const path = require('path');

const LOCALE_DIR = path.join(__dirname, 'locales');
const DEFAULT_LOCALE = 'zh-CN';
const FALLBACKS = {
  'zh-CN': ['zh-CN'],
  en: ['en', 'zh-CN'],
  fr: ['fr', 'en', 'zh-CN'],
  es: ['es', 'en', 'zh-CN'],
  ja: ['ja', 'en', 'zh-CN'],
  ko: ['ko', 'en', 'zh-CN'],
};

const dictionaries = {};
for (const file of fs.readdirSync(LOCALE_DIR)) {
  if (!file.endsWith('.json')) continue;
  dictionaries[path.basename(file, '.json')] = JSON.parse(fs.readFileSync(path.join(LOCALE_DIR, file), 'utf8'));
}

const SUPPORTED = Object.keys(dictionaries).sort((a, b) => {
  if (a === DEFAULT_LOCALE) return -1;
  if (b === DEFAULT_LOCALE) return 1;
  return a.localeCompare(b);
});

function lookup(dict, keyPath) {
  return keyPath.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), dict);
}

function interpolate(value, vars) {
  if (typeof value !== 'string' || !vars) return value;
  return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])));
}

function translate(locale, key, vars) {
  const chain = FALLBACKS[locale] || [locale, DEFAULT_LOCALE];
  for (const candidate of chain) {
    const found = lookup(dictionaries[candidate], key);
    if (found !== undefined) return interpolate(found, vars);
  }
  return key;
}

function dictionary(locale) {
  const chain = FALLBACKS[locale] || [locale, DEFAULT_LOCALE];
  for (const candidate of chain) if (dictionaries[candidate]) return dictionaries[candidate];
  return dictionaries[DEFAULT_LOCALE];
}

function isSupported(locale) {
  return Object.prototype.hasOwnProperty.call(dictionaries, locale);
}

// Maps a raw Accept-Language header onto a supported locale, honouring q weights.
function detectLocale(header) {
  if (!header) return DEFAULT_LOCALE;
  const ranked = header
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      return { tag: tag.toLowerCase(), weight: q ? Number.parseFloat(q.slice(2)) : 1 };
    })
    .filter((entry) => entry.tag && entry.tag !== '*' && Number.isFinite(entry.weight))
    .sort((a, b) => b.weight - a.weight);

  for (const { tag } of ranked) {
    const exact = SUPPORTED.find((locale) => locale.toLowerCase() === tag);
    if (exact) return exact;
    const base = tag.split('-')[0];
    const partial = SUPPORTED.find((locale) => locale.toLowerCase().split('-')[0] === base);
    if (partial) return partial;
  }
  return DEFAULT_LOCALE;
}

const INTL_TAG = { 'zh-CN': 'zh-CN', en: 'en-US', fr: 'fr-FR', es: 'es-ES', ja: 'ja-JP', ko: 'ko-KR' };

function formatMoney(amountCny, currency, locale) {
  // CNY per unit of the target currency. JPY/KRW are illustrative mid-market approximations.
  const rates = { CNY: 1, USD: 7.15, EUR: 7.75, JPY: 0.048, KRW: 0.0053 };
  const value = amountCny / (rates[currency] || 1);
  return new Intl.NumberFormat(INTL_TAG[locale] || locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(value, locale) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(INTL_TAG[locale] || locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
}

function formatDateTime(value, locale) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(INTL_TAG[locale] || locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function formatNumber(value, locale, options = {}) {
  return new Intl.NumberFormat(INTL_TAG[locale] || locale, options).format(value);
}

function countryName(country, locale) {
  if (!country) return '';
  return country.names[locale] || country.names.en || country.code;
}

module.exports = {
  SUPPORTED,
  DEFAULT_LOCALE,
  translate,
  dictionary,
  isSupported,
  detectLocale,
  formatMoney,
  formatDate,
  formatDateTime,
  formatNumber,
  countryName,
};
